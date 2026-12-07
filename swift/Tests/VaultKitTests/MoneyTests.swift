import Foundation
import Testing
@testable import VaultKit

@Suite("Money")
struct MoneyTests {
    @Test("decodes from a bare integer, as the wire sends it")
    func decodesFromBareInteger() throws {
        let m = try JSONDecoder().decode(Money.self, from: Data("1234".utf8))
        #expect(m.cents == 1234)
    }

    @Test("round-trips as the same integer")
    func roundTrips() throws {
        let data = try JSONEncoder().encode(Money(cents: 999_999_999))
        #expect(String(decoding: data, as: UTF8.self) == "999999999")
    }

    @Test("rejects non-positive charge amounts without a round trip", arguments: [
        (Int64(0), false), (Int64(-1), false), (Int64(1), true),
    ])
    func rejectsNonPositive(cents: Int64, valid: Bool) {
        #expect(Money(cents: cents).isValidChargeAmount == valid)
    }

    @Test("formats exactly where binary floating point would not")
    func formatsExactly() {
        // The reason Money is an integer: 0.1 + 0.2 != 0.3 in Double, so a
        // client accumulating dollars as Double would drift. Ten cents plus
        // twenty is exactly thirty here.
        let en = Locale(identifier: "en_US")
        #expect(Money(cents: 10 + 20).formatted(locale: en) == "$0.30")
        #expect(Money(cents: 65_536).formatted(locale: en) == "$655.36")
        #expect(Money(cents: 1).formatted(locale: en) == "$0.01")
    }

    @Test("keeps amounts distinct beyond Double's exact integer range")
    func beyondDoublePrecision() {
        // int64 cents runs past 2^53, where Double stops representing
        // consecutive integers exactly. These two must not collapse.
        #expect(Money(cents: 9_007_199_254_740_993) != Money(cents: 9_007_199_254_740_992))
    }
}

@Suite("Money parsing")
struct MoneyParsingTests {
    @Test("accepts what people type", arguments: [
        ("12", 1200), ("12.5", 1250), ("12.34", 1234), ("$12.34", 1234), ("$ 7", 700),
        ("1,234.50", 123_450), ("  0.01 ", 1), ("20000", 2_000_000), ("0.1", 10),
    ] as [(String, Int64)])
    func accepts(input: String, cents: Int64) throws {
        #expect(try Money(parsing: input).cents == cents)
    }

    @Test("rejects what cannot be charged, with the reason", arguments: [
        ("", Money.ParseProblem.empty), ("   ", .empty), ("-5", .notPositive), ("0", .notPositive),
        ("0.00", .notPositive), ("1.234", .tooManyDecimals), ("abc", .malformed), ("1.2.3", .malformed),
        ("12,34", .malformed), ("1,2345", .malformed), ("12.", .malformed), (".5", .malformed),
        ("1e3", .malformed), ("99999999999999999999", .tooLarge),
    ])
    func rejects(input: String, problem: Money.ParseProblem) {
        #expect(throws: problem) { try Money(parsing: input) }
    }
}
