import Foundation
import Testing
@testable import VaultKit

@Suite("Error classification")
struct VaultErrorTests {
    private func err(_ status: Int, _ body: String = "", retryAfter: TimeInterval? = nil) -> VaultError? {
        VaultError.from(status: status, body: Data(body.utf8), retryAfter: retryAfter)
    }

    @Test("2xx is not an error", arguments: [200, 201, 204])
    func successIsNotAnError(status: Int) {
        #expect(err(status) == nil)
    }

    @Test("maps the gateway's statuses onto the taxonomy")
    func mapsStatuses() {
        #expect(err(400, #"{"error":"bad body"}"#) == .badRequest(message: "bad body"))
        #expect(err(401, #"{"error":"missing bearer token"}"#)
                == .unauthenticated(message: "missing bearer token"))
        #expect(err(404, #"{"error":"order not found"}"#) == .notFound(message: "order not found"))
        #expect(err(409, retryAfter: 1) == .inProgress(retryAfter: 1))
        #expect(err(422, #"{"error":"idempotency key already used with a different amount"}"#)
                == .keyConflict(message: "idempotency key already used with a different amount"))
        #expect(err(429, retryAfter: 1) == .rateLimited(retryAfter: 1))
        #expect(err(503, retryAfter: 1) == .unavailable(status: 503, retryAfter: 1))
    }

    @Test("a declined payment carries the order back")
    func declinedCarriesOrder() throws {
        // 402 returns the order body, so the UI can show what was declined
        // rather than just failing.
        let body = """
        {"order_id":"9","status":"FAILED","amount_cents":500,
         "created_at":"2026-12-07T09:30:00Z"}
        """
        let e = err(402, body)
        guard case .declined(let order) = e else {
            Issue.record("expected .declined, got \(String(describing: e))"); return
        }
        #expect(order?.id == "9")
        #expect(order?.status == .failed)
    }

    @Test("an unknown status is surfaced, not bucketed by class")
    func unknownStatusSurfaced() {
        // A 418 is not a 400, and guessing which it resembles is worse than
        // reporting that the contract was not matched.
        guard case .unexpectedResponse(let status, _)? = err(418, "teapot") else {
            Issue.record("expected .unexpectedResponse"); return
        }
        #expect(status == 418)
    }

    @Test("falls back to a standard reason when the body is not the error shape")
    func nonJSONBody() {
        // A proxy or load balancer in front of the gateway returns HTML, not
        // {"error": ...}. That must not crash the mapping.
        guard case .unavailable? = err(502, "<html>Bad Gateway</html>") else {
            Issue.record("expected .unavailable"); return
        }
    }

    @Test("classifies what may be retried")
    func retryability() {
        #expect(VaultError.transport(reason: "timed out").isRetryable)
        #expect(VaultError.rateLimited(retryAfter: 1).isRetryable)
        #expect(VaultError.unavailable(status: 503, retryAfter: nil).isRetryable)

        // A decline is a successful answer of "no". Retrying it automatically
        // hammers the issuer and is how a merchant account gets flagged.
        #expect(!VaultError.declined(order: nil).isRetryable)
        #expect(!VaultError.badRequest(message: "").isRetryable)
        #expect(!VaultError.unauthenticated(message: "").isRetryable)
    }

    @Test("classifies what must reuse the original idempotency key")
    func keyReuse() {
        // The whole reason this client exists. On a transport failure the
        // request may have been fully processed and only the response lost, so
        // a retry under a FRESH key would create a second order and charge
        // twice. Same for 5xx, where the gateway may have completed some steps.
        #expect(VaultError.transport(reason: "connection lost").mustReuseIdempotencyKey)
        #expect(VaultError.unavailable(status: 503, retryAfter: nil).mustReuseIdempotencyKey)

        // Rate limiting is rejected in middleware before any service runs, so
        // nothing happened server-side.
        #expect(!VaultError.rateLimited(retryAfter: 1).mustReuseIdempotencyKey)
    }

    @Test("a 409 means a charge is running: retried, and only under the same key")
    func inProgressReusesKey() {
        // The gateway sends 409 with Retry-After while a charge for this order
        // is mid-flight. Read as a rejection, the next tap would mint a fresh
        // key and start a second charge beside the first. It is the opposite:
        // the outcome is still coming.
        let e = VaultError.inProgress(retryAfter: 1)
        #expect(e.isRetryable)
        #expect(e.mustReuseIdempotencyKey)
        #expect(e.retryAfter == 1)
    }

    @Test("a 422 key conflict is neither retried nor papered over with a new key")
    func keyConflictIsTerminal() {
        let e = VaultError.keyConflict(message: "x")
        #expect(!e.isRetryable, "the same key will conflict again")
        #expect(!e.mustReuseIdempotencyKey)
    }

    @Test("every retryable error either reuses the key or provably did nothing")
    func retryableErrorsAreSafe() {
        // A property rather than a case list: if someone later adds a retryable
        // case, they are forced to think about key reuse instead of inheriting
        // a default. The only retryable error allowed NOT to reuse the key is
        // rate limiting, which the gateway rejects before any service is called.
        let all: [VaultError] = [
            .transport(reason: "x"), .badRequest(message: "x"), .unauthenticated(message: "x"),
            .notFound(message: "x"), .declined(order: nil), .rateLimited(retryAfter: nil),
            .unavailable(status: 500, retryAfter: nil), .unexpectedResponse(status: 418, body: "x"),
            .inProgress(retryAfter: nil), .keyConflict(message: "x"),
        ]
        for e in all where e.isRetryable {
            if case .rateLimited = e { continue }
            #expect(e.mustReuseIdempotencyKey, "retryable \(e) must reuse the idempotency key")
        }
    }

    @Test("surfaces the server's Retry-After")
    func retryAfterSurfaced() {
        #expect(VaultError.rateLimited(retryAfter: 1).retryAfter == 1)
        #expect(VaultError.unavailable(status: 503, retryAfter: 2.5).retryAfter == 2.5)
        #expect(VaultError.declined(order: nil).retryAfter == nil)
    }
}
