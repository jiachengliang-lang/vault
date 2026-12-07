import Foundation

#if canImport(FoundationNetworking)
import FoundationNetworking  // URLSession lives here on Linux
#endif

/// One HTTP round trip.
public struct HTTPResponse: Sendable, Hashable {
    public let status: Int
    public let headers: [String: String]
    public let body: Data

    public init(status: Int, headers: [String: String] = [:], body: Data = Data()) {
        self.status = status
        self.headers = headers
        self.body = body
    }

    /// Case-insensitive header lookup. HTTP header names are case-insensitive
    /// per RFC 9110, and URLSession, a proxy, and a test fixture will not agree
    /// on casing -- so looking one up by exact key is a bug waiting to happen.
    public func header(_ name: String) -> String? {
        headers.first { $0.key.caseInsensitiveCompare(name) == .orderedSame }?.value
    }

    public var retryAfter: TimeInterval? {
        header("Retry-After").flatMap(TimeInterval.init)
    }

    /// The gateway sets `Idempotent-Replayed: true` when a request matched an
    /// existing key, so the client can tell "charged" from "already charged"
    /// and say so instead of implying a second payment went through.
    public var wasReplayed: Bool {
        header("Idempotent-Replayed")?.lowercased() == "true"
    }
}

/// The seam between the client and the network.
///
/// Everything above this protocol -- retry, backoff, idempotency, the whole
/// checkout state machine -- is tested against fakes that return canned
/// responses or throw. That matters because the behaviour worth testing here is
/// what happens when the network *misbehaves*: a connection dropped after the
/// server committed, a 503 mid-sequence, a response lost on the way back. Those
/// are close to impossible to provoke reliably against a real socket and
/// trivial to express as a fake.
public protocol HTTPTransport: Sendable {
    func send(_ request: URLRequest) async throws -> HTTPResponse
}

/// The real one.
public struct URLSessionTransport: HTTPTransport {
    private let session: URLSession

    public init(session: URLSession = .shared) {
        self.session = session
    }

    public func send(_ request: URLRequest) async throws -> HTTPResponse {
        do {
            let (data, response) = try await session.data(for: request)
            guard let http = response as? HTTPURLResponse else {
                throw VaultError.transport(reason: "response was not HTTP")
            }
            var headers: [String: String] = [:]
            for (k, v) in http.allHeaderFields {
                if let k = k as? String, let v = v as? String { headers[k] = v }
            }
            return HTTPResponse(status: http.statusCode, headers: headers, body: data)
        } catch let error as VaultError {
            throw error
        } catch {
            // Everything URLSession throws -- timeout, connection lost, DNS
            // failure, airplane mode -- collapses to `transport`, which the
            // taxonomy marks as "may have been processed; reuse the key".
            throw VaultError.transport(reason: error.localizedDescription)
        }
    }
}
