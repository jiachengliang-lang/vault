import Foundation
import Testing
@testable import VaultKit

/// A fresh directory per test, removed afterwards.
struct TempDir: ~Copyable {
    let url: URL
    init() throws {
        url = FileManager.default.temporaryDirectory
            .appendingPathComponent("vaultkit-store-\(UUID().uuidString)", isDirectory: true)
        try FileManager.default.createDirectory(at: url, withIntermediateDirectories: true)
    }
    deinit { try? FileManager.default.removeItem(at: url) }
}

extension Fixtures {
    static func record(_ key: String = UUID().uuidString, cents: Int64 = 4200, user: String = "user-a",
                       startedAt: Date = Date(), state: CheckoutRecord.State = .inFlight) -> CheckoutRecord {
        CheckoutRecord(key: IdempotencyKey(key)!, amount: Money(cents: cents), userID: user,
                       startedAt: startedAt, state: state)
    }
}

@Suite("File checkout store")
struct CheckoutStoreTests {
    @Test("a saved record survives reopening the store")
    func durableAcrossReopen() async throws {
        let dir = try TempDir()
        let r = Fixtures.record("key-1")
        try await FileCheckoutStore(directory: dir.url).save(r)

        // A new instance on the same directory stands in for the next launch.
        let reopened = try FileCheckoutStore(directory: dir.url)
        #expect(try await reopened.load() == [r])
    }

    @Test("saving the same key replaces the record instead of adding one")
    func upserts() async throws {
        let dir = try TempDir()
        let store = try FileCheckoutStore(directory: dir.url)
        var r = Fixtures.record("key-1")
        try await store.save(r)
        r.state = .settled(orderID: "ord_1", status: .paid)
        try await store.save(r)
        try await store.save(Fixtures.record("key-2"))

        let loaded = try await store.load()
        #expect(loaded.count == 2)
        #expect(loaded.first { $0.key.value == "key-1" }?.state == .settled(orderID: "ord_1", status: .paid))
    }

    @Test("remove deletes the record, and removing it again is harmless")
    func removeIsIdempotent() async throws {
        let dir = try TempDir()
        let store = try FileCheckoutStore(directory: dir.url)
        let r = Fixtures.record("key-1")
        try await store.save(r)
        try await store.remove(key: r.key)
        try await store.remove(key: r.key)
        #expect(try await FileCheckoutStore(directory: dir.url).load().isEmpty)
    }

    @Test("an empty store loads as no records")
    func emptyLoadsEmpty() async throws {
        let dir = try TempDir()
        #expect(try await FileCheckoutStore(directory: dir.url).load().isEmpty)
    }

    @Test("a corrupt file is reported, never treated as empty or overwritten")
    func corruptFileFailsLoudly() async throws {
        // An unreadable file may hold an in-flight key. Reading it as "nothing
        // pending" -- or saving over it -- is how that key gets lost and the
        // next tap charges twice.
        let dir = try TempDir()
        let file = dir.url.appendingPathComponent("checkout-records.json")
        try Data("{ not json".utf8).write(to: file)
        let store = try FileCheckoutStore(directory: dir.url)

        await #expect(throws: CheckoutStoreError.self) { try await store.load() }
        await #expect(throws: CheckoutStoreError.self) { try await store.save(Fixtures.record()) }
        #expect(try Data(contentsOf: file) == Data("{ not json".utf8), "the file must be left as it was")
    }

    @Test("a temp file left by a crash mid-write is cleaned up on open")
    func leftoverTempRemoved() async throws {
        let dir = try TempDir()
        let store = try FileCheckoutStore(directory: dir.url)
        let r = Fixtures.record("key-1")
        try await store.save(r)
        let litter = dir.url.appendingPathComponent("checkout-records.json.tmp-crashed")
        try Data("half a write".utf8).write(to: litter)

        let reopened = try FileCheckoutStore(directory: dir.url)
        #expect(!FileManager.default.fileExists(atPath: litter.path))
        #expect(try await reopened.load() == [r], "the real file is untouched")
    }

    @Test("the records file is readable only by its owner")
    func ownerOnly() async throws {
        let dir = try TempDir()
        try await FileCheckoutStore(directory: dir.url).save(Fixtures.record())
        let attrs = try FileManager.default.attributesOfItem(
            atPath: dir.url.appendingPathComponent("checkout-records.json").path)
        #expect((attrs[.posixPermissions] as? NSNumber)?.intValue == 0o600)
    }

    @Test("concurrent saves from many tasks all land")
    func concurrentSaves() async throws {
        let dir = try TempDir()
        let store = try FileCheckoutStore(directory: dir.url)
        await withTaskGroup(of: Void.self) { group in
            for i in 0..<20 {
                group.addTask { try? await store.save(Fixtures.record("key-\(i)")) }
            }
        }
        #expect(try await store.load().count == 20)
    }
}
