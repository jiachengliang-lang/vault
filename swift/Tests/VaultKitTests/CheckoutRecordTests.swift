import Foundation
import Testing
@testable import VaultKit

@Suite("Checkout record")
struct CheckoutRecordTests {
    private func roundTrip(_ r: CheckoutRecord) throws -> CheckoutRecord {
        try JSONDecoder().decode(CheckoutRecord.self, from: JSONEncoder().encode(r))
    }

    private func record(_ state: CheckoutRecord.State) -> CheckoutRecord {
        CheckoutRecord(key: IdempotencyKey("key-1")!, amount: Money(cents: 4200), userID: "user-a",
                       startedAt: Date(timeIntervalSince1970: 1_800_000_000), state: state,
                       attempts: 2, lastAttemptAt: Date(timeIntervalSince1970: 1_800_000_060))
    }

    @Test("every state survives being written and read back",
          arguments: [CheckoutRecord.State.inFlight,
                      .settled(orderID: "ord_1", status: .paid),
                      .settled(orderID: "ord_2", status: .unknown("REFUNDED")),
                      .abandoned(reason: "400: bad body")])
    func roundTrips(state: CheckoutRecord.State) throws {
        let r = record(state)
        #expect(try roundTrip(r) == r)
    }

    @Test("the key is stored as a bare string")
    func keyIsFlat() throws {
        // The on-disk shape is read by future builds of the app, so it is a
        // compatibility surface; the flattest shape is the easiest to keep.
        let json = try #require(String(data: JSONEncoder().encode(record(.inFlight)), encoding: .utf8))
        #expect(json.contains(#""key":"key-1""#), "got \(json)")
    }

    @Test("a corrupt key on disk fails to decode rather than producing a bad key")
    func corruptKeyRejected() throws {
        // Start from a valid record and corrupt only the key, so the failure
        // can only come from the key's own validation.
        let valid = try #require(String(data: JSONEncoder().encode(record(.inFlight)), encoding: .utf8))
        let tooLong = String(repeating: "k", count: IdempotencyKey.maxLength + 1)
        let corrupt = valid.replacingOccurrences(of: #""key":"key-1""#, with: #""key":"\#(tooLong)""#)
        #expect(corrupt != valid)
        #expect(throws: DecodingError.self) {
            try JSONDecoder().decode(CheckoutRecord.self, from: Data(corrupt.utf8))
        }
        let fixed = valid.replacingOccurrences(of: #""key":"key-1""#, with: #""key":"key-2""#)
        #expect(try JSONDecoder().decode(CheckoutRecord.self, from: Data(fixed.utf8)).key.value == "key-2")
    }

    @Test("only inFlight is unresolved")
    func resolution() {
        #expect(!CheckoutRecord.State.inFlight.isResolved)
        #expect(CheckoutRecord.State.settled(orderID: "o", status: .failed).isResolved)
        #expect(CheckoutRecord.State.abandoned(reason: "x").isResolved)
    }
}
