import Foundation
import Testing
@testable import VaultKit

@Suite("Order decoding")
struct OrderTests {
    private var decoder: JSONDecoder {
        let d = JSONDecoder()
        d.dateDecodingStrategy = .iso8601  // the gateway emits Go's time.RFC3339
        return d
    }

    @Test("decodes an order in the gateway's shape")
    func decodesOrder() throws {
        let json = """
        {"order_id":"7f3a","status":"PAID","amount_cents":4200,
         "created_at":"2026-12-07T09:30:00Z"}
        """
        let o = try decoder.decode(Order.self, from: Data(json.utf8))
        #expect(o.id == "7f3a")
        #expect(o.status == .paid)
        #expect(o.amount == Money(cents: 4200))
        // Built from components rather than an epoch constant: the point is
        // that RFC3339 is parsed as UTC, and a hand-computed magic number tests
        // the author's arithmetic as much as the decoder.
        var utc = DateComponents()
        (utc.year, utc.month, utc.day) = (2026, 12, 7)
        (utc.hour, utc.minute, utc.second) = (9, 30, 0)
        utc.timeZone = TimeZone(identifier: "UTC")
        #expect(o.createdAt == Calendar(identifier: .gregorian).date(from: utc))
    }

    @Test("an unrecognised status decodes instead of throwing")
    func unknownStatusDecodes() throws {
        // The point of OrderStatus.unknown. A build already on someone's phone
        // cannot be force-updated; if the server adds a state, a closed enum
        // would throw here and take the whole order list down over a value the
        // client only had to render as text.
        let json = """
        {"order_id":"1","status":"REFUNDED","amount_cents":1,
         "created_at":"2026-12-07T09:30:00Z"}
        """
        let o = try decoder.decode(Order.self, from: Data(json.utf8))
        #expect(o.status == .unknown("REFUNDED"))
        #expect(o.status.rawValue == "REFUNDED", "raw value must survive for display")
    }

    @Test("one unknown status does not fail the whole page")
    func unknownStatusInPage() throws {
        let json = """
        {"orders":[
          {"order_id":"1","status":"PAID","amount_cents":1,"created_at":"2026-12-07T09:30:00Z"},
          {"order_id":"2","status":"REFUNDED","amount_cents":2,"created_at":"2026-12-07T09:31:00Z"}
        ],"next_cursor":"abc"}
        """
        let page = try decoder.decode(OrderPage.self, from: Data(json.utf8))
        #expect(page.orders.count == 2)
        #expect(page.hasMore)
    }

    @Test("an unknown status is not assumed terminal")
    func unknownIsNotTerminal() {
        // The client does not get to guess what a status it has never seen means.
        #expect(!OrderStatus.unknown("REFUNDED").isTerminal)
        #expect(!OrderStatus.pending.isTerminal)
        #expect(OrderStatus.paid.isTerminal)
        #expect(OrderStatus.failed.isTerminal)
    }

    @Test("status round-trips through its raw value", arguments: [
        OrderStatus.pending, .paid, .failed, .unknown("REFUNDED"),
    ])
    func statusRoundTrips(status: OrderStatus) {
        #expect(OrderStatus(rawValue: status.rawValue) == status)
    }

    @Test("an absent cursor means end of results")
    func absentCursor() throws {
        let json = #"{"orders":[]}"#  // next_cursor is omitempty on the wire
        let page = try decoder.decode(OrderPage.self, from: Data(json.utf8))
        #expect(page.nextCursor == nil)
        #expect(!page.hasMore)
    }
}
