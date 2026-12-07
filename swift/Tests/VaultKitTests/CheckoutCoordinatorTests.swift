import Foundation
import Testing
@testable import VaultKit

/// A transport that runs a closure per request, so a test can look at the world
/// at the moment the request leaves the device.
actor ProbeTransport: HTTPTransport {
    private let handler: @Sendable (URLRequest) async throws -> HTTPResponse
    private(set) var sent: [URLRequest] = []
    init(_ handler: @escaping @Sendable (URLRequest) async throws -> HTTPResponse) { self.handler = handler }
    func send(_ request: URLRequest) async throws -> HTTPResponse {
        sent.append(request)
        return try await handler(request)
    }
    func keys() -> [String?] { sent.map { $0.value(forHTTPHeaderField: "Idempotency-Key") } }
}

/// Holds every request until `open()`, so a test can start a second call while
/// the first is still on the wire.
actor GatedTransport: HTTPTransport {
    private var waiting: [CheckedContinuation<Void, Never>] = []
    private var isOpen = false
    private(set) var sent: [URLRequest] = []
    private let response: HTTPResponse
    init(_ response: HTTPResponse) { self.response = response }
    func send(_ request: URLRequest) async throws -> HTTPResponse {
        sent.append(request)
        if !isOpen { await withCheckedContinuation { waiting.append($0) } }
        return response
    }
    func open() { isOpen = true; waiting.forEach { $0.resume() }; waiting = [] }
    func count() -> Int { sent.count }
}

/// Passes the first save through, then fails every later write: the app was
/// killed right after the write-ahead record reached the disk, so nothing it
/// did afterwards was ever recorded.
actor KilledAfterFirstSave: CheckoutStore {
    private let inner: FileCheckoutStore
    private var saves = 0
    init(_ inner: FileCheckoutStore) { self.inner = inner }
    func save(_ record: CheckoutRecord) async throws {
        saves += 1
        guard saves == 1 else { throw CheckoutStoreError.io(call: "killed", errno: 0, path: "") }
        try await inner.save(record)
    }
    func load() async throws -> [CheckoutRecord] { try await inner.load() }
    func remove(key: IdempotencyKey) async throws { throw CheckoutStoreError.io(call: "killed", errno: 0, path: "") }
}

/// A store whose disk is full: nothing can be written.
struct FullDiskStore: CheckoutStore {
    func save(_ record: CheckoutRecord) async throws { throw CheckoutStoreError.io(call: "write", errno: ENOSPC, path: "") }
    func load() async throws -> [CheckoutRecord] { [] }
    func remove(key: IdempotencyKey) async throws {}
}

private let t0 = Date(timeIntervalSince1970: 1_800_000_000)

private func response(_ status: Int, id: String = "ord_1", orderStatus: String = "PAID",
                      replayed: Bool = false, retryAfter: Bool = false) -> HTTPResponse {
    var headers: [String: String] = [:]
    if replayed { headers["Idempotent-Replayed"] = "true" }
    if retryAfter { headers["Retry-After"] = "1" }
    let body = (200...299).contains(status) || status == 402
        ? Fixtures.orderJSON(id: id, status: orderStatus) : #"{"error":"x"}"#
    return HTTPResponse(status: status, headers: headers, body: Data(body.utf8))
}

private func client(_ transport: any HTTPTransport, maxAttempts: Int = 1) -> VaultClient {
    VaultClient(baseURL: URL(string: "https://vault.test")!, token: { "t" }, transport: transport,
                retryPolicy: RetryPolicy(maxAttempts: maxAttempts, jitter: { _ in 0 }),
                sleeper: RecordingSleeper())
}

private func coordinator(_ store: any CheckoutStore, _ transport: any HTTPTransport,
                         user: String = "user-a", now: Date = t0,
                         policy: CheckoutFreshnessPolicy = CheckoutFreshnessPolicy()) -> CheckoutCoordinator {
    CheckoutCoordinator(userID: user, client: client(transport), store: store, policy: policy,
                        clock: { now })
}

@Suite("Checkout coordinator")
struct CheckoutCoordinatorTests {
    // MARK: Write-ahead ordering

    @Test("the record is on disk, in flight, before the request leaves the device")
    func recordsBeforeSending() async throws {
        let dir = try TempDir()
        let store = try FileCheckoutStore(directory: dir.url)
        let seenOnDisk = Counter()
        let transport = ProbeTransport { request in
            // Read the disk with a *separate* store instance, as the next
            // launch would, at the instant the request is sent.
            let onDisk = try await FileCheckoutStore(directory: dir.url).load()
            let key = request.value(forHTTPHeaderField: "Idempotency-Key")
            if onDisk.contains(where: { $0.key.value == key && $0.state == .inFlight }) {
                await seenOnDisk.bump()
            }
            return response(201)
        }
        _ = try await coordinator(store, transport).checkout(amount: Money(cents: 4200), key: .generate())
        #expect(await seenOnDisk.value == 1, "the key must be durable before the request is sent")
    }

    @Test("if the record cannot be written, nothing is sent")
    func noRecordNoRequest() async {
        let transport = FakeTransport(status: 201, body: Fixtures.orderJSON())
        let c = CheckoutCoordinator(userID: "user-a", client: client(transport), store: FullDiskStore())
        await #expect(throws: CheckoutStoreError.self) { try await c.checkout(amount: Money(cents: 4200), key: .generate()) }
        #expect(await transport.requests().isEmpty,
                "a payment the device cannot remember is one it cannot safely resolve")
    }

    // MARK: The kill

    @Test("killed after the server charged: the next launch resends the identical key and gets the replay")
    func killMidCheckoutResumesUnderSameKey() async throws {
        let dir = try TempDir()

        // Launch 1. The server charges and answers, but the app is killed right
        // after the write-ahead record hit the disk, so the outcome is never
        // recorded. As far as the device knows, this payment is unresolved.
        let firstWire = FakeTransport(status: 201, body: Fixtures.orderJSON(id: "ord_42"))
        let killed = KilledAfterFirstSave(try FileCheckoutStore(directory: dir.url))
        _ = try? await coordinator(killed, firstWire).checkout(amount: Money(cents: 4200), key: .generate())
        let sentKey = try #require(await firstWire.idempotencyKeys().first ?? nil)

        // Launch 2: a fresh coordinator over a fresh store on the same directory.
        let secondWire = FakeTransport([.respond(response(200, id: "ord_42", replayed: true))])
        let relaunched = coordinator(try FileCheckoutStore(directory: dir.url), secondWire,
                                     now: t0.addingTimeInterval(60))
        let resolutions = try await relaunched.resolvePending()

        #expect(await secondWire.idempotencyKeys() == [sentKey],
                "the resend must carry the identical key -- a fresh one is a second charge")
        guard case .completed(let record, let result)? = resolutions.first, resolutions.count == 1 else {
            Issue.record("expected one completed resolution, got \(resolutions)"); return
        }
        #expect(result.order.id == "ord_42")
        #expect(result.wasReplayed, "reported as 'already charged', not as a new charge")
        #expect(record.attempts == 2)
        #expect(record.state == .settled(orderID: "ord_42", status: .paid))
    }

    @Test("killed with an unknown outcome: the record stays in flight with the same key")
    func unknownOutcomeKeepsKey() async throws {
        let dir = try TempDir()
        let store = try FileCheckoutStore(directory: dir.url)
        let wire = FakeTransport([.fail(.transport(reason: "The network connection was lost."))])
        await #expect(throws: VaultError.self) {
            try await coordinator(store, wire).checkout(amount: Money(cents: 4200), key: .generate())
        }
        let records = try await store.load()
        #expect(records.count == 1)
        #expect(records.first?.state == .inFlight)
        #expect(records.first?.key.value == (await wire.idempotencyKeys().first ?? nil))
    }

    // MARK: Resolution is idempotent

    @Test("resolution is safe to run again and again")
    func resolveTwice() async throws {
        let dir = try TempDir()
        let store = try FileCheckoutStore(directory: dir.url)
        try await store.save(Fixtures.record("k1", startedAt: t0))
        let wire = FakeTransport([.respond(response(200, replayed: true))])
        let c = coordinator(store, wire)

        #expect(try await c.resolvePending().count == 1)
        #expect(try await c.resolvePending().isEmpty, "a settled record is not re-sent")
        #expect(try await c.resolvePending().isEmpty)
        #expect(await wire.requests().count == 1, "one request, however many times resolution runs")
        #expect(try await store.load().isEmpty, "and the settled record is cleaned up after a run")
    }

    @Test("two overlapping resolutions send each key once")
    func overlappingResolutions() async throws {
        let dir = try TempDir()
        let store = try FileCheckoutStore(directory: dir.url)
        try await store.save(Fixtures.record("k1", startedAt: t0))
        let wire = GatedTransport(response(200, replayed: true))
        let c = coordinator(store, wire)

        // The first call is suspended on the wire when the second one starts:
        // actor methods interleave at every await.
        let first = Task { try await c.resolvePending() }
        while await wire.count() == 0 { await Task.yield() }
        // Run the second call as a task too, and always open the gate: if the
        // guard is broken, the second call is itself stuck on the gate, and a
        // direct await here would hang the suite instead of failing the test.
        let second = Task { try await c.resolvePending() }
        for _ in 0..<1_000 where await wire.count() < 2 { await Task.yield() }
        await wire.open()
        let firstResult = try await first.value
        let secondResult = try await second.value

        #expect(await wire.count() == 1, "the key in flight is skipped, not sent twice")
        #expect(firstResult.count + secondResult.count == 1)
    }

    @Test("a settled record is never re-sent")
    func settledNeverResent() async throws {
        let dir = try TempDir()
        let store = try FileCheckoutStore(directory: dir.url)
        try await store.save(Fixtures.record("k1", startedAt: t0, state: .settled(orderID: "o", status: .paid)))
        try await store.save(Fixtures.record("k2", startedAt: t0, state: .abandoned(reason: "400")))
        let wire = FakeTransport(status: 201, body: Fixtures.orderJSON())

        #expect(try await coordinator(store, wire).resolvePending().isEmpty)
        #expect(await wire.requests().isEmpty)
    }

    // MARK: Ownership

    @Test("another user's pending record is left alone")
    func otherUsersRecordUntouched() async throws {
        // Idempotency is per user: sending user A's key under user B's session
        // would not replay A's order, it would charge B.
        let dir = try TempDir()
        let store = try FileCheckoutStore(directory: dir.url)
        let theirs = Fixtures.record("k1", user: "user-a", startedAt: t0)
        try await store.save(theirs)
        let wire = FakeTransport(status: 201, body: Fixtures.orderJSON())

        #expect(try await coordinator(store, wire, user: "user-b").resolvePending().isEmpty)
        #expect(await wire.requests().isEmpty)
        #expect(try await store.load() == [theirs], "still there for user A's next session")
    }

    // MARK: What each answer does to the record

    @Test("a 409, 429, 503 or 401 leaves the record in flight to try again",
          arguments: [409, 429, 503, 401])
    func unknownOutcomesStayPending(status: Int) async throws {
        let dir = try TempDir()
        let store = try FileCheckoutStore(directory: dir.url)
        try await store.save(Fixtures.record("k1", startedAt: t0))
        let wire = FakeTransport([.respond(response(status, retryAfter: true))])

        let resolutions = try await coordinator(store, wire).resolvePending()
        guard case .stillPending(let record, _)? = resolutions.first else {
            Issue.record("expected stillPending, got \(resolutions)"); return
        }
        #expect(record.attempts == 1)
        #expect(try await store.load().first?.state == .inFlight)
    }

    @Test("a decline settles the record and is never retried")
    func declineSettles() async throws {
        let dir = try TempDir()
        let store = try FileCheckoutStore(directory: dir.url)
        let wire = FakeTransport([.respond(response(402, id: "ord_9", orderStatus: "FAILED"))])
        let c = coordinator(store, wire)

        await #expect(throws: VaultError.self) { try await c.checkout(amount: Money(cents: 2_000_000), key: .generate()) }
        #expect(try await store.load().first?.state == .settled(orderID: "ord_9", status: .failed))
        _ = try await c.resolvePending()
        #expect(await wire.requests().count == 1)
    }

    @Test("a 400 abandons the record: the same request is rejected every time")
    func badRequestAbandons() async throws {
        let dir = try TempDir()
        let store = try FileCheckoutStore(directory: dir.url)
        let wire = FakeTransport([.respond(response(400))])
        await #expect(throws: VaultError.self) {
            try await coordinator(store, wire).checkout(amount: Money(cents: 4200), key: .generate())
        }
        guard case .abandoned? = try await store.load().first?.state else {
            Issue.record("expected abandoned"); return
        }
    }

    @Test("a garbled success keeps the key: the server may well have charged")
    func unparseableSuccessStaysPending() async throws {
        let dir = try TempDir()
        let store = try FileCheckoutStore(directory: dir.url)
        let wire = FakeTransport(status: 201, body: "<html>proxy</html>")
        await #expect(throws: VaultError.self) {
            try await coordinator(store, wire).checkout(amount: Money(cents: 4200), key: .generate())
        }
        #expect(try await store.load().first?.state == .inFlight)
    }

    // MARK: Staleness

    @Test("a stale record is surfaced for confirmation, not charged")
    func staleIsSurfaced() async throws {
        let dir = try TempDir()
        let store = try FileCheckoutStore(directory: dir.url)
        let old = Fixtures.record("k1", startedAt: t0)
        try await store.save(old)
        let wire = FakeTransport(status: 201, body: Fixtures.orderJSON())
        let later = t0.addingTimeInterval(2 * 24 * 60 * 60)   // two days on

        let resolutions = try await coordinator(store, wire, now: later).resolvePending(now: later)
        #expect(resolutions == [.needsConfirmation(old)])
        #expect(await wire.requests().isEmpty, "nothing is charged without the person agreeing")
        #expect(try await store.load() == [old], "and it is kept for them to decide")
    }

    @Test("confirming a stale record sends it under its own key")
    func confirmStaleSends() async throws {
        let dir = try TempDir()
        let store = try FileCheckoutStore(directory: dir.url)
        try await store.save(Fixtures.record("k1", startedAt: t0))
        let wire = FakeTransport(status: 201, body: Fixtures.orderJSON())
        let later = t0.addingTimeInterval(2 * 24 * 60 * 60)
        let c = coordinator(store, wire, now: later)

        let resolution = try await c.confirmStale(key: IdempotencyKey("k1")!)
        guard case .completed? = resolution else { Issue.record("got \(String(describing: resolution))"); return }
        #expect(await wire.idempotencyKeys() == ["k1"])
    }

    @Test("dismissing a stale record stops it being sent")
    func dismissStaleAbandons() async throws {
        let dir = try TempDir()
        let store = try FileCheckoutStore(directory: dir.url)
        try await store.save(Fixtures.record("k1", startedAt: t0))
        let wire = FakeTransport(status: 201, body: Fixtures.orderJSON())
        let later = t0.addingTimeInterval(2 * 24 * 60 * 60)
        let c = coordinator(store, wire, now: later)

        try await c.dismissStale(key: IdempotencyKey("k1")!)
        _ = try await c.resolvePending(now: later)
        #expect(await wire.requests().isEmpty)
    }

    @Test("the freshness window: inside it resolves, past it asks")
    func freshnessBoundary() {
        let policy = CheckoutFreshnessPolicy(autoResolveWithin: 15 * 60)
        let r = Fixtures.record(startedAt: t0)
        #expect(policy.mayAutoResolve(r, at: t0.addingTimeInterval(15 * 60)))
        #expect(!policy.mayAutoResolve(r, at: t0.addingTimeInterval(15 * 60 + 1)))
    }

    @Test("the window cannot outlast the server's own give-up time")
    func windowCappedAtServer() {
        // The reconciler fails never-charged orders after an hour. Past that,
        // client and server would disagree about whether the attempt is live.
        #expect(CheckoutFreshnessPolicy(autoResolveWithin: 7 * 24 * 60 * 60).autoResolveWithin
                == CheckoutFreshnessPolicy.serverAbandonAfter)
        #expect(CheckoutFreshnessPolicy(autoResolveWithin: -5).autoResolveWithin == 0)
        #expect(CheckoutFreshnessPolicy().autoResolveWithin == 15 * 60)
    }

    // MARK: Retry and key ownership

    @Test("Try again resends the same key and finishes the payment")
    func retrySameKey() async throws {
        let dir = try TempDir()
        let store = try FileCheckoutStore(directory: dir.url)
        let wire = FakeTransport([
            .fail(.transport(reason: "offline")),
            .respond(response(200, id: "ord_5", replayed: true)),
        ])
        let c = coordinator(store, wire)
        let key = IdempotencyKey.generate()
        await #expect(throws: VaultError.self) { try await c.checkout(amount: Money(cents: 1000), key: key) }

        let resolution = try await c.retry(key: key)
        guard case .completed(_, let result)? = resolution else { Issue.record("got \(String(describing: resolution))"); return }
        #expect(result.order.id == "ord_5")
        #expect(await wire.idempotencyKeys() == [key.value, key.value])
    }

    @Test("a key that already belongs to a payment cannot start another")
    func keyNotReused() async throws {
        let dir = try TempDir()
        let store = try FileCheckoutStore(directory: dir.url)
        let wire = FakeTransport(status: 201, body: Fixtures.orderJSON())
        let c = coordinator(store, wire)
        let key = IdempotencyKey.generate()
        _ = try await c.checkout(amount: Money(cents: 1000), key: key)

        await #expect(throws: VaultError.self) { try await c.checkout(amount: Money(cents: 2000), key: key) }
        #expect(await wire.requests().count == 1, "the second payment never left the device")
    }
}
