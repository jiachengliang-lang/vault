import Foundation

/// The lifecycle state of an order, as reported by `/v1/orders`.
///
/// `unknown` is deliberate and is the most important decision in this file.
/// A native client cannot be force-updated: once a build is on a phone it may
/// run for years. If the server later introduces a status this build has never
/// heard of — `REFUNDED`, say — a closed enum would fail to decode and take the
/// whole order list down with it, for a value the client only needed to show as
/// text. Carrying the raw string through keeps an unrecognised status a display
/// problem instead of an outage, and keeps the server free to add states
/// without waiting for every client to catch up.
public enum OrderStatus: Sendable, Hashable {
    case pending
    case paid
    case failed
    case unknown(String)

    public var rawValue: String {
        switch self {
        case .pending: "PENDING"
        case .paid: "PAID"
        case .failed: "FAILED"
        case .unknown(let raw): raw
        }
    }

    public init(rawValue: String) {
        switch rawValue {
        case "PENDING": self = .pending
        case "PAID": self = .paid
        case "FAILED": self = .failed
        default: self = .unknown(rawValue)
        }
    }

    /// Whether this order has reached a state the server will not move it out of.
    /// `unknown` is treated as non-terminal: the client does not get to assume
    /// what a status it has never seen means.
    public var isTerminal: Bool {
        switch self {
        case .paid, .failed: true
        case .pending, .unknown: false
        }
    }
}

extension OrderStatus: Codable {
    public init(from decoder: any Decoder) throws {
        self.init(rawValue: try decoder.singleValueContainer().decode(String.self))
    }

    public func encode(to encoder: any Encoder) throws {
        var c = encoder.singleValueContainer()
        try c.encode(rawValue)
    }
}

/// One order, mirroring the gateway's `orderView`.
public struct Order: Sendable, Hashable, Codable, Identifiable {
    public let id: String
    public let status: OrderStatus
    public let amount: Money
    public let createdAt: Date

    enum CodingKeys: String, CodingKey {
        case id = "order_id"
        case status
        case amount = "amount_cents"
        case createdAt = "created_at"
    }

    public init(id: String, status: OrderStatus, amount: Money, createdAt: Date) {
        self.id = id
        self.status = status
        self.amount = amount
        self.createdAt = createdAt
    }
}

/// One page of orders. The server paginates by keyset, not offset, so the
/// cursor is an opaque token and the client must not try to interpret or
/// synthesise one — it either has the server's cursor or it is at the end.
public struct OrderPage: Sendable, Hashable, Codable {
    public let orders: [Order]
    public let nextCursor: String?

    enum CodingKeys: String, CodingKey {
        case orders
        case nextCursor = "next_cursor"
    }

    public var hasMore: Bool { nextCursor != nil }

    public init(orders: [Order], nextCursor: String?) {
        self.orders = orders
        self.nextCursor = nextCursor
    }
}
