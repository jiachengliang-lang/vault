import Foundation
import Testing
@testable import VaultKit

/// A scripted HTTPTransport that records what it was sent.
///
/// Each element of `script` is one attempt's outcome, so a test can say
/// "the connection drops, then the retry succeeds" directly.
actor FakeTransport: HTTPTransport {
    enum Outcome: Sendable {
        case respond(HTTPResponse)
        case fail(VaultError)
    }

    private var script: [Outcome]
    private(set) var sent: [URLRequest] = []

    init(_ script: [Outcome]) { self.script = script }

    init(status: Int, headers: [String: String] = [:], body: String = "") {
        self.script = [.respond(HTTPResponse(status: status, headers: headers,
                                             body: Data(body.utf8)))]
    }

    func send(_ request: URLRequest) async throws -> HTTPResponse {
        sent.append(request)
        // The last outcome repeats, so a test only scripts what it cares about.
        let outcome = script.count > 1 ? script.removeFirst() : (script.first ?? .fail(.transport(reason: "no script")))
        switch outcome {
        case .respond(let r): return r
        case .fail(let e): throw e
        }
    }

    func requests() -> [URLRequest] { sent }
    func idempotencyKeys() -> [String?] {
        sent.map { $0.value(forHTTPHeaderField: "Idempotency-Key") }
    }
}

enum Fixtures {
    static func orderJSON(id: String = "ord_1", status: String = "PAID",
                          cents: Int64 = 4200) -> String {
        """
        {"order_id":"\(id)","status":"\(status)","amount_cents":\(cents),
         "created_at":"2026-12-07T09:30:00Z"}
        """
    }

    /// A client whose retries never actually sleep.
    static func client(_ transport: FakeTransport,
                       maxAttempts: Int = 4,
                       token: @escaping @Sendable () async throws -> String = { "test-token" })
    -> VaultClient {
        VaultClient(
            baseURL: URL(string: "https://vault.test")!,
            token: token,
            transport: transport,
            retryPolicy: RetryPolicy(maxAttempts: maxAttempts, jitter: { _ in 0 }),
            sleeper: RecordingSleeper()
        )
    }
}
