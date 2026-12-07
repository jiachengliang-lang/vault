import Foundation
import Testing
@testable import VaultKit

/// Records what it was asked to wait for; never actually waits.
actor RecordingSleeper: Sleeper {
    private(set) var slept: [TimeInterval] = []
    func sleep(for duration: TimeInterval) async throws { slept.append(duration) }
    func recorded() -> [TimeInterval] { slept }
}

@Suite("Retry policy")
struct RetryPolicyTests {
    /// Jitter pinned to its ceiling, so the schedule is the exponential curve
    /// itself and the assertions are exact.
    private func atCeiling(maxAttempts: Int = 4, base: TimeInterval = 0.25,
                           max maxDelay: TimeInterval = 8.0) -> RetryPolicy {
        RetryPolicy(maxAttempts: maxAttempts, baseDelay: base, maxDelay: maxDelay, jitter: { $0 })
    }

    @Test("backoff doubles per attempt")
    func backoffDoubles() {
        let p = atCeiling()
        #expect(p.delay(beforeAttempt: 2) == 0.25)
        #expect(p.delay(beforeAttempt: 3) == 0.50)
        #expect(p.delay(beforeAttempt: 4) == 1.00)
        #expect(p.delay(beforeAttempt: 5) == 2.00)
    }

    @Test("backoff is capped")
    func backoffCapped() {
        let p = atCeiling(base: 1.0, max: 4.0)
        #expect(p.delay(beforeAttempt: 10) == 4.0, "must not grow without bound")
    }

    @Test("full jitter keeps every delay inside its window")
    func jitterWithinWindow() {
        // The real RNG, many draws: every value must land in [0, ceiling].
        let p = RetryPolicy(baseDelay: 0.25, maxDelay: 8.0)
        for attempt in 2...6 {
            let ceiling = min(8.0, 0.25 * pow(2.0, Double(attempt - 2)))
            for _ in 0..<200 {
                let d = p.delay(beforeAttempt: attempt)
                #expect(d >= 0 && d <= ceiling, "delay \(d) outside 0...\(ceiling)")
            }
        }
    }

    @Test("full jitter actually spreads clients out")
    func jitterSpreads() {
        // The point of jitter: clients that failed together must not come back
        // together. Plain exponential backoff would return one identical value
        // here and re-crush a recovering service.
        let p = RetryPolicy(baseDelay: 1.0, maxDelay: 8.0)
        let draws = Set((0..<500).map { _ in p.delay(beforeAttempt: 4) })
        #expect(draws.count > 100, "expected a spread of delays, got \(draws.count) distinct")
    }

    @Test("a server-supplied Retry-After overrides the computed backoff")
    func retryAfterWins() {
        // The server knows when it will be ready; the client is guessing.
        let p = atCeiling()
        #expect(p.delay(beforeAttempt: 2, retryAfter: 5) == 5)
        #expect(p.delay(beforeAttempt: 9, retryAfter: 1) == 1, "even when it is shorter than the backoff")
    }

    @Test("a negative Retry-After is clamped, not trusted")
    func negativeRetryAfterClamped() {
        #expect(atCeiling().delay(beforeAttempt: 2, retryAfter: -10) == 0)
    }

    @Test("retries a retryable failure and then succeeds")
    func retriesThenSucceeds() async throws {
        let sleeper = RecordingSleeper()
        let attempts = Counter()
        let result = try await atCeiling().run(sleeper: sleeper) { attempt in
            await attempts.bump()
            if attempt < 3 { throw VaultError.unavailable(status: 503, retryAfter: nil) }
            return "ok"
        }
        #expect(result == "ok")
        #expect(await attempts.value == 3)
        #expect(await sleeper.recorded() == [0.25, 0.50])
    }

    @Test("does not retry what the taxonomy says is final")
    func doesNotRetryTerminal() async {
        let sleeper = RecordingSleeper()
        let attempts = Counter()
        do {
            _ = try await atCeiling().run(sleeper: sleeper) { _ in
                await attempts.bump()
                throw VaultError.declined(order: nil)
            }
            Issue.record("expected the decline to propagate")
        } catch {
            #expect(error as? VaultError == .declined(order: nil))
        }
        #expect(await attempts.value == 1, "a decline must not be retried")
        #expect(await sleeper.recorded().isEmpty)
    }

    @Test("gives up after maxAttempts and reports the last error")
    func givesUp() async {
        let sleeper = RecordingSleeper()
        let attempts = Counter()
        do {
            _ = try await atCeiling(maxAttempts: 3).run(sleeper: sleeper) { _ in
                await attempts.bump()
                throw VaultError.transport(reason: "connection lost")
            }
            Issue.record("expected it to give up")
        } catch {
            #expect(error as? VaultError == .transport(reason: "connection lost"))
        }
        #expect(await attempts.value == 3)
        #expect(await sleeper.recorded().count == 2, "one sleep between each pair of attempts")
    }

    @Test("honours Retry-After across a real retry sequence")
    func honoursRetryAfterInSequence() async throws {
        let sleeper = RecordingSleeper()
        _ = try await atCeiling().run(sleeper: sleeper) { attempt in
            if attempt == 1 { throw VaultError.rateLimited(retryAfter: 1) }
            return 0
        }
        #expect(await sleeper.recorded() == [1.0], "the gateway sends Retry-After: 1 on 429")
    }
}

actor Counter {
    private(set) var value = 0
    func bump() { value += 1 }
}
