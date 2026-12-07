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

extension Money {
    /// Why typed text is not a chargeable amount, in words to show the person.
    public enum ParseProblem: Error, Sendable, Equatable, CustomStringConvertible {
        case empty, notPositive, tooManyDecimals, malformed, tooLarge

        public var description: String {
            switch self {
            case .empty: "Enter an amount."
            case .notPositive: "The amount must be more than zero."
            case .tooManyDecimals: "Use at most two decimal places."
            case .malformed: "Enter an amount like 12.34."
            case .tooLarge: "That amount is too large."
            }
        }
    }

    /// Parse what a person typed ("$1,234.50", "1234.5", "12") into exact cents.
    ///
    /// Digit-by-digit, never through `Double`: a binary float turns some
    /// decimal amounts into near-misses (0.1 + 0.2 is not 0.3), and a charge
    /// must be exact. Same rules as the web client's `parseAmount`, so the two
    /// clients accept and reject the same input.
    public init(parsing input: String) throws(ParseProblem) {
        var text = input.trimmingCharacters(in: .whitespaces)
        guard !text.isEmpty else { throw .empty }
        guard !text.hasPrefix("-") else { throw .notPositive }
        if text.hasPrefix("$") { text = String(text.dropFirst()).trimmingCharacters(in: .whitespaces) }

        let parts = text.split(separator: ".", omittingEmptySubsequences: false)
        guard parts.count <= 2 else { throw .malformed }
        let whole = String(parts[0])
        let fraction = parts.count == 2 ? String(parts[1]) : ""
        if fraction.count > 2, fraction.allSatisfy(\.isASCIIDigit) { throw .tooManyDecimals }
        guard parts.count == 1 || (1...2).contains(fraction.count), fraction.allSatisfy(\.isASCIIDigit)
        else { throw .malformed }

        // Whole part: plain digits, or digits grouped by thousands commas.
        let groups = whole.split(separator: ",", omittingEmptySubsequences: false)
        let grouped = groups.count > 1
            && (1...3).contains(groups[0].count)
            && groups.dropFirst().allSatisfy { $0.count == 3 }
        guard !whole.isEmpty, groups.count == 1 || grouped,
              groups.allSatisfy({ !$0.isEmpty && $0.allSatisfy(\.isASCIIDigit) })
        else { throw .malformed }

        var cents: Int64 = 0
        for digit in groups.joined() + fraction.padding(toLength: 2, withPad: "0", startingAt: 0) {
            let (times10, o1) = cents.multipliedReportingOverflow(by: 10)
            let (next, o2) = times10.addingReportingOverflow(Int64(digit.asciiValue! - 48))
            guard !o1, !o2 else { throw .tooLarge }
            cents = next
        }
        guard cents > 0 else { throw .notPositive }
        self.init(cents: cents)
    }
}

private extension Character {
    var isASCIIDigit: Bool { isASCII && isNumber }
}
