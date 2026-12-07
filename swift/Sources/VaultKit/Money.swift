import Foundation

/// An amount of money, held as a whole number of minor units (cents).
///
/// The wire contract is `amount_cents: int64` and this type keeps it that way
/// end to end. Money is never represented as `Double` anywhere in this client:
/// binary floating point cannot hold 0.1 exactly, so `0.1 + 0.2 != 0.3`, and a
/// payment client that rounds is a client that eventually charges the wrong
/// amount. Formatting for display is the only place a decimal appears, and it
/// is produced from the integer rather than stored.
public struct Money: Sendable, Hashable, Codable {
    /// Whole minor units. 1234 is $12.34.
    public let cents: Int64

    public init(cents: Int64) {
        self.cents = cents
    }

    /// The server rejects non-positive amounts with a 400, so the client should
    /// not spend a round trip discovering that.
    public var isValidChargeAmount: Bool { cents > 0 }

    public static let zero = Money(cents: 0)

    // Encoded as a bare integer, not an object: `Money` is a wrapper over the
    // wire's `amount_cents`, and it has to round-trip as that same integer.
    public init(from decoder: any Decoder) throws {
        cents = try decoder.singleValueContainer().decode(Int64.self)
    }

    public func encode(to encoder: any Encoder) throws {
        var c = encoder.singleValueContainer()
        try c.encode(cents)
    }
}

extension Money {
    /// Localised currency text for display, derived from the integer.
    public func formatted(currencyCode: String = "USD", locale: Locale = .current) -> String {
        let f = NumberFormatter()
        f.numberStyle = .currency
        f.currencyCode = currencyCode
        f.locale = locale
        // Decimal, not Double: exact base-10 scaling of the integer.
        let amount = Decimal(cents) / Decimal(100)
        return f.string(from: amount as NSDecimalNumber) ?? "\(cents)"
    }
}

extension Money: CustomStringConvertible {
    public var description: String { formatted() }
}
