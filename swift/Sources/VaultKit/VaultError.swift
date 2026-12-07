import Foundation

/// Everything that can go wrong talking to Vault, classified by what the client
/// should do about it.
///
/// The classification is the valuable part, not the cases. A payments client
/// has to answer one question after every failure: *may I send this again under
/// the same idempotency key?* Getting it wrong in one direction abandons money
/// the user already owes; getting it wrong in the other charges them twice.
/// Encoding the answer in the error type means each call site cannot forget to
/// ask.
public enum VaultError: Error, Sendable, Hashable {
    /// The request never got an answer: connection refused, DNS failure, TLS
    /// failure, timeout, cellular dropped mid-flight. The defining property is
    /// that the client *cannot know* whether the server processed it.
    case transport(reason: String)

    /// 400. The client built a bad request. Retrying sends the same bad request.
    case badRequest(message: String)

    /// 401. No token, expired token, or a token the gateway would not parse.
    case unauthenticated(message: String)

    /// 404. Includes asking for an order belonging to someone else — the
    /// gateway deliberately returns 404 rather than 403 so that order IDs
    /// cannot be probed for existence.
    case notFound(message: String)

    /// 402. The payment was declined. This is a *business outcome*, not a
    /// failure: the server did its job and the answer was no. Retrying the same
    /// card gets the same answer.
    case declined(order: Order?)

    /// 409. The order already exists and a charge for it is in progress right
    /// now -- typically a retry that arrived while the first request is still
    /// charging. The gateway sends `Retry-After`. The outcome is *not* known yet:
    /// the card may be charged a moment from now. So this is the opposite of a
    /// rejection; the only safe move is to ask again under the same key.
    case inProgress(retryAfter: TimeInterval?)

    /// 422. This idempotency key was already used for a different amount, so the
    /// gateway refused to treat the request as a retry. An order exists under
    /// this key, so this is neither "nothing happened" nor something a retry can
    /// fix; it means the caller reused a key for new work, which is a bug.
    case keyConflict(message: String)

    /// 429. Rate limited. The gateway sends `Retry-After`.
    case rateLimited(retryAfter: TimeInterval?)

    /// 5xx. The server could not complete the request right now. The gateway's
    /// own words for 503 are "retry with the same Idempotency-Key".
    case unavailable(status: Int, retryAfter: TimeInterval?)

    /// The response did not match the contract — unparseable body, or a status
    /// this client has no rule for. Surfaced rather than guessed at.
    case unexpectedResponse(status: Int, body: String)
}

extension VaultError {
    /// Whether sending the identical request again could plausibly succeed.
    ///
    /// Note `declined` is false. It is tempting to treat a declined card as
    /// transient, but the server answered successfully and the answer was no;
    /// retrying it automatically would hammer the issuer and is how clients get
    /// their merchant account flagged.
    public var isRetryable: Bool {
        switch self {
        case .transport, .inProgress, .rateLimited, .unavailable:
            true
        case .badRequest, .unauthenticated, .notFound, .declined, .keyConflict, .unexpectedResponse:
            false
        }
    }

    /// Whether a retry must reuse the original idempotency key.
    ///
    /// True for exactly the failures where the server may already have done the
    /// work. `transport` is the dangerous one: the request may have been fully
    /// processed and the response lost on the way back, so a retry under a
    /// *fresh* key would create a second order and charge the user twice. This
    /// is the case a browser rarely reaches and a phone on cellular hits often.
    public var mustReuseIdempotencyKey: Bool {
        switch self {
        // 409 belongs here, not with the rejections: a charge is running now, so
        // a fresh key would start a second one beside it.
        case .transport, .inProgress, .unavailable:
            true
        // Rate limiting is rejected at the gateway's middleware before any
        // service is called, so nothing happened server-side. Reusing the key
        // is still harmless, and the retry path does reuse it; what matters is
        // that correctness does not depend on it here.
        case .rateLimited:
            false
        // A key conflict must not be "fixed" by retrying the same key (it will
        // conflict again) or hidden by minting a new one (an order exists).
        case .badRequest, .unauthenticated, .notFound, .declined, .keyConflict, .unexpectedResponse:
            false
        }
    }

    /// Server-suggested delay before retrying, when it sent one.
    public var retryAfter: TimeInterval? {
        switch self {
        case .inProgress(let after): after
        case .rateLimited(let after): after
        case .unavailable(_, let after): after
        default: nil
        }
    }
}

extension VaultError {
    /// Map an HTTP response onto the taxonomy.
    ///
    /// Unknown statuses become `unexpectedResponse` rather than being bucketed
    /// by class. A 418 is not a 400 and guessing which is worse than saying so.
    static func from(status: Int, body: Data, retryAfter: TimeInterval?) -> VaultError? {
        if (200...299).contains(status) { return nil }

        let message = Self.decodeMessage(from: body)
            ?? HTTPURLResponse.localizedString(forStatusCode: status)

        switch status {
        case 400: return .badRequest(message: message)
        case 401: return .unauthenticated(message: message)
        case 402: return .declined(order: try? Self.jsonDecoder.decode(Order.self, from: body))
        case 404: return .notFound(message: message)
        case 409: return .inProgress(retryAfter: retryAfter)
        case 422: return .keyConflict(message: message)
        case 429: return .rateLimited(retryAfter: retryAfter)
        case 500...599: return .unavailable(status: status, retryAfter: retryAfter)
        default:
            return .unexpectedResponse(status: status, body: String(decoding: body, as: UTF8.self))
        }
    }

    /// The gateway's error body is `{"error": "..."}`.
    private static func decodeMessage(from body: Data) -> String? {
        struct ErrorBody: Decodable { let error: String }
        return try? JSONDecoder().decode(ErrorBody.self, from: body).error
    }

    static let jsonDecoder: JSONDecoder = {
        let d = JSONDecoder()
        d.dateDecodingStrategy = .iso8601
        return d
    }()
}

extension VaultError: LocalizedError {
    public var errorDescription: String? {
        switch self {
        case .transport(let reason): "Could not reach Vault: \(reason)"
        case .badRequest(let m): m
        case .unauthenticated(let m): m
        case .notFound(let m): m
        case .declined: "The payment was declined."
        case .inProgress: "This payment is still being processed."
        case .keyConflict(let m): m
        case .rateLimited: "Too many requests. Try again in a moment."
        case .unavailable: "Vault is temporarily unavailable."
        case .unexpectedResponse(let status, _): "Unexpected response from Vault (\(status))."
        }
    }
}
