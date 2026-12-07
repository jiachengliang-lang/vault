import Foundation
import Testing
@testable import VaultKit

@Suite("VaultClient")
struct VaultClientTests {
    @Test("a checkout carries the caller's idempotency key")
    func sendsKey() async throws {
        let t = FakeTransport(status: 201, body: Fixtures.orderJSON())
        let key = IdempotencyKey.generate()
        _ = try await Fixtures.client(t).checkout(amount: Money(cents: 4200), idempotencyKey: key)

        #expect(await t.idempotencyKeys() == [key.value])
        let req = try #require(await t.requests().first)
        #expect(req.httpMethod == "POST")
        #expect(req.url?.path == "/v1/checkout")
        #expect(req.value(forHTTPHeaderField: "Authorization") == "Bearer test-token")
    }

    @Test("a connection lost after the server committed resolves to one charge")
    func droppedConnectionChargesOnce() async throws {
        // The scenario this whole client exists for, and the one a browser tab
        // rarely reaches. The gateway created and charged the order, then the
        // cellular connection dropped before the response arrived, so the
        // client cannot know it succeeded. It retries under the SAME key; the
        // gateway recognises it and replays the original order rather than
        // creating a second one.
        let t = FakeTransport([
            .fail(.transport(reason: "The network connection was lost.")),
            .respond(HTTPResponse(status: 200,
                                  headers: ["Idempotent-Replayed": "true"],
                                  body: Data(Fixtures.orderJSON(id: "ord_7").utf8))),
        ])
        let key = IdempotencyKey.generate()
        let result = try await Fixtures.client(t)
            .checkout(amount: Money(cents: 4200), idempotencyKey: key)

        let keys = await t.idempotencyKeys()
        #expect(keys.count == 2, "it retried")
        #expect(keys == [key.value, key.value],
                "both attempts must carry the identical key -- a fresh key here is a double charge")
        #expect(result.order.id == "ord_7")
        #expect(result.wasReplayed, "the UI must say 'already charged', not 'charged'")
    }

    @Test("a 503 is retried under the same key, as the gateway instructs")
    func retriesUnavailableWithSameKey() async throws {
        let t = FakeTransport([
            .respond(HTTPResponse(status: 503, headers: ["Retry-After": "1"],
                                  body: Data(#"{"error":"temporarily unavailable, retry with the same Idempotency-Key"}"#.utf8))),
            .respond(HTTPResponse(status: 201, body: Data(Fixtures.orderJSON().utf8))),
        ])
        let key = IdempotencyKey.generate()
        let result = try await Fixtures.client(t)
            .checkout(amount: Money(cents: 100), idempotencyKey: key)

        #expect(await t.idempotencyKeys() == [key.value, key.value])
        #expect(!result.wasReplayed)
    }

    @Test("a 409 while the first charge is running is retried under the same key")
    func retriesInProgressWithSameKey() async throws {
        // A retry can land while the original request is still charging; the
        // gateway answers 409 with Retry-After. Treating that as a rejection
        // would let the next tap mint a fresh key and charge again.
        let t = FakeTransport([
            .respond(HTTPResponse(status: 409, headers: ["Retry-After": "1"],
                                  body: Data(#"{"error":"payment in progress"}"#.utf8))),
            .respond(HTTPResponse(status: 200, headers: ["Idempotent-Replayed": "true"],
                                  body: Data(Fixtures.orderJSON(id: "ord_3").utf8))),
        ])
        let key = IdempotencyKey.generate()
        let result = try await Fixtures.client(t)
            .checkout(amount: Money(cents: 4200), idempotencyKey: key)

        #expect(await t.idempotencyKeys() == [key.value, key.value])
        #expect(result.order.id == "ord_3")
        #expect(result.wasReplayed)
    }

    @Test("a decline is returned, not retried")
    func declineNotRetried() async {
        let t = FakeTransport(status: 402, body: Fixtures.orderJSON(id: "ord_9", status: "FAILED"))
        do {
            _ = try await Fixtures.client(t)
                .checkout(amount: Money(cents: 500), idempotencyKey: .generate())
            Issue.record("expected a decline")
        } catch let error as VaultError {
            guard case .declined(let order) = error else {
                Issue.record("expected .declined, got \(error)"); return
            }
            #expect(order?.id == "ord_9")
        } catch {
            Issue.record("unexpected error \(error)")
        }
        #expect(await t.requests().count == 1, "a decline must cost exactly one attempt")
    }

    @Test("a non-positive amount fails without a round trip")
    func rejectsBadAmountLocally() async {
        let t = FakeTransport(status: 201, body: Fixtures.orderJSON())
        do {
            _ = try await Fixtures.client(t).checkout(amount: .zero, idempotencyKey: .generate())
            Issue.record("expected a local rejection")
        } catch {
            #expect(error as? VaultError
                    == .badRequest(message: "amount must be a positive number of cents"))
        }
        #expect(await t.requests().isEmpty, "the gateway should never have been called")
    }

    @Test("the token is fetched per attempt, not once per client")
    func tokenPerAttempt() async throws {
        // A retry sequence can outlive a short-lived token. Caching one at
        // construction guarantees a 401 on the attempt that matters, and the
        // taxonomy does not retry a 401.
        let fetches = Counter()
        let t = FakeTransport([
            .fail(.unavailable(status: 503, retryAfter: nil)),
            .respond(HTTPResponse(status: 201, body: Data(Fixtures.orderJSON().utf8))),
        ])
        let client = Fixtures.client(t, token: {
            await fetches.bump()
            return "token-\(await fetches.value)"
        })
        _ = try await client.checkout(amount: Money(cents: 1), idempotencyKey: .generate())

        #expect(await fetches.value == 2)
        let auth = await t.requests().map { $0.value(forHTTPHeaderField: "Authorization") }
        #expect(auth == ["Bearer token-1", "Bearer token-2"], "the retry used a fresh token")
    }

    @Test("gives up after maxAttempts without ever changing the key")
    func exhaustsAttemptsOnOneKey() async {
        let t = FakeTransport([.fail(.transport(reason: "offline"))])
        let key = IdempotencyKey.generate()
        _ = try? await Fixtures.client(t, maxAttempts: 3)
            .checkout(amount: Money(cents: 1), idempotencyKey: key)

        let keys = await t.idempotencyKeys()
        #expect(keys.count == 3)
        #expect(Set(keys.compactMap { $0 }) == [key.value],
                "every attempt in the sequence must share one key")
    }

    @Test("passes the server's opaque cursor straight back")
    func paginationPassesCursor() async throws {
        let t = FakeTransport(status: 200, body: #"{"orders":[],"next_cursor":"xyz"}"#)
        let page = try await Fixtures.client(t).orders(limit: 20, cursor: "abc==")

        let url = try #require(await t.requests().first?.url)
        let items = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems ?? []
        #expect(items.contains(URLQueryItem(name: "cursor", value: "abc==")))
        #expect(items.contains(URLQueryItem(name: "limit", value: "20")))
        #expect(page.nextCursor == "xyz")
    }

    @Test("a 2xx whose body breaks the contract is reported, not swallowed")
    func malformedSuccessBody() async {
        let t = FakeTransport(status: 201, body: "{not json")
        do {
            _ = try await Fixtures.client(t)
                .checkout(amount: Money(cents: 1), idempotencyKey: .generate())
            Issue.record("expected a protocol violation")
        } catch {
            guard case .unexpectedResponse? = error as? VaultError else {
                Issue.record("expected .unexpectedResponse, got \(error)"); return
            }
        }
    }
}

@Suite("Idempotency keys")
struct IdempotencyKeyTests {
    @Test("rejects lengths the gateway would 400")
    func enforcesLength() {
        #expect(IdempotencyKey("") == nil)
        #expect(IdempotencyKey(String(repeating: "a", count: 129)) == nil)
        #expect(IdempotencyKey(String(repeating: "a", count: 128)) != nil)
        #expect(IdempotencyKey("a") != nil)
    }

    @Test("generated keys are unique")
    func generatedKeysUnique() {
        let keys = Set((0..<1000).map { _ in IdempotencyKey.generate().value })
        #expect(keys.count == 1000)
    }

    @Test("a generated key fits the gateway's limit")
    func generatedKeyFits() {
        #expect(IdempotencyKey.generate().value.count <= IdempotencyKey.maxLength)
    }
}
