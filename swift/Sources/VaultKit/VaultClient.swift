import Foundation

#if canImport(FoundationNetworking)
import FoundationNetworking
#endif

/// The outcome of a checkout.
///
/// `wasReplayed` is surfaced rather than hidden because it is the difference
/// between "we charged you" and "you were already charged" -- the same 2xx to a
/// naive client, and a materially different sentence to show a person.
public struct CheckoutResult: Sendable, Hashable {
    public let order: Order
    public let wasReplayed: Bool
}

/// A typed client for the Vault `/v1` API.
public struct VaultClient: Sendable {
    private let baseURL: URL
    private let transport: any HTTPTransport
    private let retryPolicy: RetryPolicy
    private let sleeper: any Sleeper
    private let token: @Sendable () async throws -> String

    public init(
        baseURL: URL,
        token: @escaping @Sendable () async throws -> String,
        transport: any HTTPTransport = URLSessionTransport(),
        retryPolicy: RetryPolicy = RetryPolicy(),
        sleeper: any Sleeper = TaskSleeper()
    ) {
        self.baseURL = baseURL
        self.token = token
        self.transport = transport
        self.retryPolicy = retryPolicy
        self.sleeper = sleeper
    }

    // MARK: - Endpoints

    /// `POST /v1/checkout`.
    ///
    /// The caller supplies the key; this method will not invent one. Retries
    /// inside here reuse that same key, so a checkout interrupted by a dropped
    /// connection resolves to the original order instead of a second charge.
    public func checkout(
        amount: Money,
        idempotencyKey key: IdempotencyKey
    ) async throws -> CheckoutResult {
        guard amount.isValidChargeAmount else {
            throw VaultError.badRequest(message: "amount must be a positive number of cents")
        }
        let body = try JSONEncoder().encode(["amount_cents": amount.cents])

        let response = try await send(
            "POST", path: "/v1/checkout", body: body,
            headers: ["Idempotency-Key": key.value]
        )
        return CheckoutResult(
            order: try decode(Order.self, from: response),
            wasReplayed: response.wasReplayed
        )
    }

    /// `GET /v1/orders`. Keyset pagination: pass the previous page's cursor.
    public func orders(limit: Int? = nil, cursor: String? = nil) async throws -> OrderPage {
        var query: [URLQueryItem] = []
        if let limit { query.append(URLQueryItem(name: "limit", value: String(limit))) }
        // The cursor is opaque and goes back exactly as received; the client
        // must never parse or synthesise one.
        if let cursor { query.append(URLQueryItem(name: "cursor", value: cursor)) }
        return try decode(OrderPage.self, from: try await send("GET", path: "/v1/orders", query: query))
    }

    /// `GET /v1/orders/:id`.
    public func order(id: String) async throws -> Order {
        try decode(Order.self, from: try await send("GET", path: "/v1/orders/\(id)"))
    }

    /// `GET /healthz`. Unauthenticated.
    public func isHealthy() async -> Bool {
        guard var c = URLComponents(url: baseURL, resolvingAgainstBaseURL: false) else { return false }
        c.path = "/healthz"
        guard let url = c.url else { return false }
        return ((try? await transport.send(URLRequest(url: url)))?.status).map { (200...299).contains($0) } ?? false
    }

    // MARK: - Plumbing

    private func send(
        _ method: String,
        path: String,
        query: [URLQueryItem] = [],
        body: Data? = nil,
        headers: [String: String] = [:]
    ) async throws -> HTTPResponse {
        try await retryPolicy.run(sleeper: sleeper) { _ in
            var request = URLRequest(url: try url(path: path, query: query))
            request.httpMethod = method
            request.httpBody = body
            if body != nil {
                request.setValue("application/json", forHTTPHeaderField: "Content-Type")
            }
            // Fetched per attempt, not once: a retry sequence can outlive a
            // short-lived token, and sending an expired one guarantees a 401
            // that the taxonomy will not retry.
            request.setValue("Bearer \(try await token())", forHTTPHeaderField: "Authorization")
            for (k, v) in headers { request.setValue(v, forHTTPHeaderField: k) }

            let response = try await transport.send(request)
            if let error = VaultError.from(status: response.status, body: response.body,
                                           retryAfter: response.retryAfter) {
                throw error
            }
            return response
        }
    }

    private func url(path: String, query: [URLQueryItem]) throws -> URL {
        guard var c = URLComponents(url: baseURL, resolvingAgainstBaseURL: false) else {
            throw VaultError.badRequest(message: "invalid base URL")
        }
        c.path = path
        c.queryItems = query.isEmpty ? nil : query
        guard let url = c.url else {
            throw VaultError.badRequest(message: "could not build a URL for \(path)")
        }
        return url
    }

    private func decode<T: Decodable>(_ type: T.Type, from response: HTTPResponse) throws -> T {
        do {
            return try VaultError.jsonDecoder.decode(type, from: response.body)
        } catch {
            // A 2xx whose body does not match the contract is a protocol
            // violation, not a decoding detail to swallow.
            throw VaultError.unexpectedResponse(
                status: response.status,
                body: String(decoding: response.body, as: UTF8.self))
        }
    }
}
