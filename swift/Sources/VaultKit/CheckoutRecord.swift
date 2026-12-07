import Foundation

/// A write-ahead record of one checkout attempt.
///
/// `VaultClient` already retries in-process, which covers a dropped connection.
/// It does not cover the process going away: iOS kills backgrounded apps under
/// memory pressure, the device reboots, the app crashes. If the only copy of
/// the idempotency key is in memory, all of those lose it — and the user, told
/// nothing happened, taps Pay again. A fresh key then creates a second order,
/// and they are charged twice for one purchase.
///
/// So the key is written to disk *before* the request leaves the device, and
/// stays there until the outcome is known. The ordering is the whole design:
/// recording after sending leaves the exact window the record exists to close.
///
/// This mirrors the transactional outbox the services already use — commit the
/// intent durably first, then do the side effect, then mark it done — applied
/// at the other end of the same system.
///
/// The server makes a late resolution safe: idempotency is a `UNIQUE (user_id,
/// idempotency_key)` constraint on the orders table itself, with no expiry, so a
/// key re-sent days later still replays its order rather than creating another.
public struct CheckoutRecord: Sendable, Hashable, Codable, Identifiable {
    /// What is known about the attempt's outcome.
    public enum State: Sendable, Hashable, Codable {
        /// Written before the request was sent, and kept until the server gives
        /// a definitive answer. The server may have processed it, may not have,
        /// or may be processing it now, and the client cannot tell these apart.
        /// Every unknown outcome stays here: a timeout, a 5xx after retries ran
        /// out, a 409 (a charge is running), a 401 (resolve after signing in), a
        /// 429 (the last of several in-process attempts, an earlier one of which
        /// may have gone through),
        /// and a success response whose body did not parse — the server may
        /// well have charged, so dropping the key there is a double charge
        /// waiting for the next tap. This is the state that must survive a kill.
        case inFlight

        /// The server gave a definitive answer. Covers a decline: a 402 is an
        /// outcome, not an unknown. A 402 on a *late* resolution can also mean
        /// the server gave up on an order that was never charged (its
        /// reconciler fails those after an hour), which is still "not charged".
        case settled(orderID: String, status: OrderStatus)

        /// Nothing was charged by this attempt and nothing ever will be, so the
        /// key can be let go. Only for answers that prove it, and prove it for
        /// every attempt made under the key: a 400 (the same request is rejected
        /// before any service runs, every time), a 422 (the key belongs to
        /// another amount's order, which shows in history on its own), or the person
        /// dismissing a stale attempt instead of confirming it. Kept rather than
        /// deleted so the failure is auditable.
        case abandoned(reason: String)

        /// Whether the outcome is known. Only `inFlight` needs resolving.
        public var isResolved: Bool {
            if case .inFlight = self { return false }
            return true
        }
    }

    public let key: IdempotencyKey
    public let amount: Money

    /// Whose checkout this is: the bearer token's subject.
    ///
    /// Idempotency is unique per *user*, so a key means nothing without its
    /// owner. If one person's checkout is cut off and someone else then signs
    /// in on the same device, re-sending the record under the new session would
    /// not replay the first order: it would create a new one and charge the
    /// second person. Records are only ever resolved under their own user.
    public let userID: String

    public let startedAt: Date
    public var state: State

    /// Requests sent for this attempt across launches (the in-process retries
    /// of one send count once). Lets resolution back off and lets support see
    /// how hard the client tried.
    public var attempts: Int
    public var lastAttemptAt: Date?

    public var id: String { key.value }

    public init(
        key: IdempotencyKey,
        amount: Money,
        userID: String,
        startedAt: Date,
        state: State = .inFlight,
        attempts: Int = 0,
        lastAttemptAt: Date? = nil
    ) {
        self.key = key
        self.amount = amount
        self.userID = userID
        self.startedAt = startedAt
        self.state = state
        self.attempts = attempts
        self.lastAttemptAt = lastAttemptAt
    }

    public func age(at now: Date) -> TimeInterval { now.timeIntervalSince(startedAt) }
}
