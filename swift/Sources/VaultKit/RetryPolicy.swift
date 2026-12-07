import Foundation

/// Suspends the caller. Injectable so tests exercise the backoff schedule
/// without actually waiting -- a retry test that sleeps for real is a slow test
/// that people disable.
public protocol Sleeper: Sendable {
    func sleep(for duration: TimeInterval) async throws
}

public struct TaskSleeper: Sleeper {
    public init() {}
    public func sleep(for duration: TimeInterval) async throws {
        try await Task.sleep(nanoseconds: UInt64(max(0, duration) * 1_000_000_000))
    }
}

/// Exponential backoff with full jitter.
public struct RetryPolicy: Sendable {
    public let maxAttempts: Int
    public let baseDelay: TimeInterval
    public let maxDelay: TimeInterval

    /// Draws a value in 0...ceiling. Injected so the schedule is deterministic
    /// under test; defaults to the system RNG.
    private let jitter: @Sendable (TimeInterval) -> TimeInterval

    public init(
        maxAttempts: Int = 4,
        baseDelay: TimeInterval = 0.25,
        maxDelay: TimeInterval = 8.0,
        jitter: @escaping @Sendable (TimeInterval) -> TimeInterval = { .random(in: 0...$0) }
    ) {
        self.maxAttempts = maxAttempts
        self.baseDelay = baseDelay
        self.maxDelay = maxDelay
        self.jitter = jitter
    }

    /// How long to wait before `attempt` (1-based: the delay before attempt 2
    /// is the first backoff).
    ///
    /// Full jitter -- `random(0, min(cap, base * 2^n))` -- rather than plain
    /// exponential backoff. Plain backoff keeps every client that failed at the
    /// same moment on the same schedule, so they all come back together and
    /// re-crush a service that is trying to recover. Spreading each client
    /// uniformly across its own window breaks that synchronisation. Vault's own
    /// failure drills are exactly the scenario: many clients, one outage, all
    /// retrying at once.
    ///
    /// A server-supplied `Retry-After` wins outright. The server knows when it
    /// will be ready and the client is guessing.
    public func delay(beforeAttempt attempt: Int, retryAfter: TimeInterval? = nil) -> TimeInterval {
        if let retryAfter { return max(0, retryAfter) }
        let exponent = max(0, attempt - 2)   // attempt 2 -> 2^0
        let ceiling = min(maxDelay, baseDelay * pow(2.0, Double(exponent)))
        return jitter(ceiling)
    }

    public func shouldAttempt(_ attempt: Int) -> Bool { attempt <= maxAttempts }
}

extension RetryPolicy {
    /// Run `operation`, retrying while the error says it is worth retrying.
    ///
    /// The operation receives the attempt number so a caller can tell a first
    /// send from a replay. Crucially this does NOT mint a new idempotency key
    /// per attempt -- the key is owned by the caller and held fixed across the
    /// whole sequence, which is what makes retrying safe at all.
    func run<T: Sendable>(
        sleeper: some Sleeper,
        operation: @Sendable (Int) async throws -> T
    ) async throws -> T {
        var attempt = 1
        while true {
            do {
                return try await operation(attempt)
            } catch let error as VaultError {
                guard error.isRetryable, shouldAttempt(attempt + 1) else { throw error }
                try await sleeper.sleep(
                    for: delay(beforeAttempt: attempt + 1, retryAfter: error.retryAfter))
                attempt += 1
            }
        }
    }
}
