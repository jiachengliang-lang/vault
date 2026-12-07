import Foundation

/// How long an unresolved checkout may be finished automatically.
///
/// Re-sending an old record under its key can never charge twice: the key is
/// still unique on the server, so if the first request got through, the resend
/// replays that order. But if the first request *never reached* the server,
/// the resend is the first time it hears of the payment, and it charges now.
/// Charging someone silently days after they tapped Pay is wrong even when it
/// is not a duplicate. So past the window the record is surfaced for the person
/// to confirm or dismiss instead of being sent.
///
/// The ceiling is the server's: its reconciler marks a never-charged order
/// FAILED after an hour. A client that kept auto-resolving past that would be
/// finishing attempts the server has already given up on (a resend then comes
/// back 402, not charged) or, for a request that never arrived, starting a
/// charge the person stopped expecting long ago. Inside the window both sides
/// agree the attempt is still live.
public struct CheckoutFreshnessPolicy: Sendable, Hashable {
    /// The server gives up on never-charged orders after this long; the window
    /// is capped here. Mirrors `AbandonAfter` in `internal/reconcile`.
    public static let serverAbandonAfter: TimeInterval = 60 * 60

    /// Records younger than this are re-sent on launch without asking.
    public let autoResolveWithin: TimeInterval

    /// - Parameter autoResolveWithin: Defaults to 15 minutes: long enough to
    ///   cover a crash, a reboot or an app swiped away mid-payment, short
    ///   enough that the person still remembers paying. Clamped to
    ///   `0...serverAbandonAfter`.
    public init(autoResolveWithin: TimeInterval = 15 * 60) {
        self.autoResolveWithin = min(max(0, autoResolveWithin), Self.serverAbandonAfter)
    }

    /// Whether `record` may be re-sent without asking the person first.
    public func mayAutoResolve(_ record: CheckoutRecord, at now: Date) -> Bool {
        record.age(at: now) <= autoResolveWithin
    }
}

/// What resolving one pending record came to.
public enum CheckoutResolution: Sendable, Hashable {
    /// Re-sent, and the server answered with the order: paid, or a replay of
    /// one already paid.
    case completed(CheckoutRecord, CheckoutResult)

    /// Re-sent, and the answer was a decline (or an attempt the server gave up
    /// on): nothing was charged.
    case declined(CheckoutRecord, Order?)

    /// Re-sent, and the answer proves nothing was charged (a 400 or 422).
    case abandoned(CheckoutRecord, reason: String)

    /// Re-sent, and the outcome is still unknown: offline, 5xx, a charge still
    /// running (409), rate limited (429), or signed out (401). Kept, to try
    /// again later.
    case stillPending(CheckoutRecord, VaultError)

    /// Too old to send without asking. Nothing was sent; the record is kept
    /// until the person confirms (`confirmStale`) or dismisses it
    /// (`dismissStale`).
    case needsConfirmation(CheckoutRecord)
}

/// Runs checkouts so that no crash, kill or reboot can lose an idempotency key.
///
/// `checkout` writes the record *before* sending, sends, then records the
/// outcome. `resolvePending` runs on launch and finishes whatever a previous
/// run left in flight, under the same keys.
///
/// One coordinator per signed-in user. Records belonging to anyone else are
/// left alone: idempotency is unique per user, so sending one person's key
/// under another's session would not replay their order, it would charge the
/// second person.
public actor CheckoutCoordinator {
    private let userID: String
    private let client: VaultClient
    private let store: any CheckoutStore
    private let policy: CheckoutFreshnessPolicy
    private let clock: @Sendable () -> Date

    /// Keys with a request on its way right now. Actor methods interleave at
    /// every `await`, so without this two overlapping `resolvePending` calls,
    /// or a resolve racing a checkout, would send the same key twice. The
    /// server would make that harmless; this makes it not happen.
    private var sending: Set<IdempotencyKey> = []

    public init(
        userID: String,
        client: VaultClient,
        store: any CheckoutStore,
        policy: CheckoutFreshnessPolicy = CheckoutFreshnessPolicy(),
        clock: @escaping @Sendable () -> Date = { Date() }
    ) {
        self.userID = userID
        self.client = client
        self.store = store
        self.policy = policy
        self.clock = clock
    }

    // MARK: - Checkout

    /// Pay `amount` under `key`, which the caller mints for this new payment
    /// (`IdempotencyKey.generate()`). The caller holds it so the screen can show
    /// the payment's ticket number from the moment Pay is pressed, and so its
    /// "Try again" is `retry(key:)` with the same key.
    ///
    /// The record is durable before the request is built: if `save` fails,
    /// nothing is sent, because a payment the device cannot remember is one it
    /// cannot safely resolve. When the call throws, the record says what is
    /// known: an unknown outcome leaves it in flight for `resolvePending`.
    public func checkout(amount: Money, key: IdempotencyKey) async throws -> CheckoutResult {
        guard amount.isValidChargeAmount else {
            throw VaultError.badRequest(message: "amount must be a positive number of cents")
        }
        let now = clock()
        if try await store.load().contains(where: { $0.key == key }) {
            // A key is minted for new work. Reusing one for a different payment
            // would replay the earlier order (or 422) instead of paying.
            throw VaultError.badRequest(message: "this key already belongs to a payment; use retry(key:)")
        }
        var record = CheckoutRecord(key: key, amount: amount, userID: userID,
                                    startedAt: now, attempts: 1, lastAttemptAt: now)
        try await store.save(record)   // before sending: this ordering is the design

        sending.insert(record.key)
        defer { sending.remove(record.key) }
        do {
            let result = try await client.checkout(amount: amount, idempotencyKey: record.key)
            record.state = .settled(orderID: result.order.id, status: result.order.status)
            try? await store.save(record)
            return result
        } catch {
            let (state, _) = Self.state(after: error)
            if case .inFlight = state {} else {
                record.state = state
                try? await store.save(record)
            }
            throw error
        }
    }

    // MARK: - Resolving on launch

    /// Finish every checkout a previous run left in flight, under its own key.
    ///
    /// Call on launch, and again whenever the app returns to the foreground or
    /// the network comes back. It is idempotent: a settled record is never
    /// re-sent, a key already being sent is skipped, and resending a key the
    /// server has seen only ever replays it. Records resolved in an earlier
    /// run are cleaned up here, once they have been around for a launch.
    @discardableResult
    public func resolvePending(now: Date? = nil) async throws -> [CheckoutResolution] {
        let now = now ?? clock()
        var resolutions: [CheckoutResolution] = []

        for record in try await store.load() {
            if record.state.isResolved {
                try await store.remove(key: record.key)   // reported last run; done
                continue
            }
            guard record.userID == userID, !sending.contains(record.key) else { continue }
            guard policy.mayAutoResolve(record, at: now) else {
                resolutions.append(.needsConfirmation(record))
                continue
            }
            resolutions.append(try await resend(record, at: now))
        }
        return resolutions
    }

    /// Send an unresolved payment again, under its own key: the "Try again"
    /// after an unknown outcome. Whatever happened to the earlier requests, this
    /// can only replay that payment or finish it, never start a second one.
    /// Returns nil when there is nothing pending under this key for this user.
    public func retry(key: IdempotencyKey) async throws -> CheckoutResolution? {
        guard let record = try await pendingRecord(key) else { return nil }
        return try await resend(record, at: clock())
    }

    /// The person confirmed a stale checkout: send it now, under its own key.
    /// If the first request did reach the server this replays it; if not, this
    /// is the charge they just agreed to.
    public func confirmStale(key: IdempotencyKey) async throws -> CheckoutResolution? {
        try await retry(key: key)
    }

    /// The person dismissed a stale checkout: stop trying. If the first request
    /// had in fact been charged, the order is in their history; this only
    /// stops the device asking.
    public func dismissStale(key: IdempotencyKey) async throws {
        guard var record = try await pendingRecord(key) else { return }
        record.state = .abandoned(reason: "dismissed by the person after it went stale")
        try await store.save(record)
    }

    // MARK: - Plumbing

    private func pendingRecord(_ key: IdempotencyKey) async throws -> CheckoutRecord? {
        try await store.load().first {
            $0.key == key && $0.userID == userID && !$0.state.isResolved
        }
    }

    private func resend(_ original: CheckoutRecord, at now: Date) async throws -> CheckoutResolution {
        guard !sending.contains(original.key) else { return .stillPending(original, .inProgress(retryAfter: nil)) }
        var record = original
        record.attempts += 1
        record.lastAttemptAt = now
        try await store.save(record)   // the attempt is recorded before it is made

        sending.insert(record.key)
        defer { sending.remove(record.key) }
        do {
            let result = try await client.checkout(amount: record.amount, idempotencyKey: record.key)
            record.state = .settled(orderID: result.order.id, status: result.order.status)
            try await store.save(record)
            return .completed(record, result)
        } catch {
            let (state, vaultError) = Self.state(after: error)
            record.state = state
            try await store.save(record)
            switch state {
            case .settled:
                if case .declined(let order) = vaultError { return .declined(record, order) }
                return .declined(record, nil)
            case .abandoned(let reason):
                return .abandoned(record, reason: reason)
            case .inFlight:
                return .stillPending(record, vaultError)
            }
        }
    }

    /// What a failed send proves about the attempt.
    ///
    /// Only answers that show nothing was charged let go of the key. Everything
    /// else, including errors this code has never seen, stays in flight: losing
    /// a key that was charged is a double charge on the next tap, while keeping
    /// one that was not costs one harmless replay.
    static func state(after error: any Error) -> (CheckoutRecord.State, VaultError) {
        guard let e = error as? VaultError else {
            // Cancellation, a store failure, anything unexpected: unknown.
            return (.inFlight, .transport(reason: "\(error)"))
        }
        switch e {
        case .declined(let order):
            return (.settled(orderID: order?.id ?? "", status: .failed), e)
        case .badRequest(let m):
            return (.abandoned(reason: "400: \(m)"), e)
        case .keyConflict(let m):
            return (.abandoned(reason: "422: \(m)"), e)
        // 429 belongs here even though the rate limiter rejects before any
        // service runs. The error is only the *last* attempt of an in-process
        // retry sequence: attempt one can be a dropped connection after the
        // server charged, and attempt two the 429. Letting go of the key on
        // that 429 would drop a key that was charged. A 400 or 422 has no such
        // history: the same request gets the same answer every time.
        case .transport, .unavailable, .inProgress, .rateLimited, .unauthenticated, .notFound,
             .unexpectedResponse:
            return (.inFlight, e)
        }
    }
}
