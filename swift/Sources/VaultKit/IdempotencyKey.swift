import Foundation

/// A client-generated key identifying one logical checkout attempt.
///
/// The gateway requires 1-128 characters and rejects anything else with a 400.
/// Validating here turns a wasted round trip into a compile-time-adjacent
/// failure, and makes the constraint visible next to the type it governs
/// instead of only in Go.
public struct IdempotencyKey: Sendable, Hashable, Codable, CustomStringConvertible {
    public static let maxLength = 128

    public let value: String

    public init?(_ value: String) {
        guard (1...Self.maxLength).contains(value.count) else { return nil }
        self.value = value
    }

    /// A fresh key for a NEW checkout.
    ///
    /// Deliberately not a computed property or a default argument anywhere in
    /// this module: a key that is generated implicitly is a key that gets
    /// regenerated on retry, which is the exact bug idempotency exists to
    /// prevent. Minting one is always an explicit act of starting new work.
    public static func generate() -> IdempotencyKey {
        // UUIDv4: 122 bits of randomness. Collisions between independent
        // clients would mean one user's retry replaying another's order, so
        // this is a correctness property, not just tidiness.
        IdempotencyKey(UUID().uuidString)!
    }

    public var description: String { value }

    // Persisted as a bare string. These records are written to disk and read
    // back by future versions of the app, so the on-disk shape is a
    // compatibility surface and the flattest one is the easiest to keep stable.
    public init(from decoder: any Decoder) throws {
        let raw = try decoder.singleValueContainer().decode(String.self)
        guard let key = IdempotencyKey(raw) else {
            throw DecodingError.dataCorruptedError(
                in: try decoder.singleValueContainer(),
                debugDescription: "idempotency key must be 1...\(Self.maxLength) characters")
        }
        self = key
    }

    public func encode(to encoder: any Encoder) throws {
        var c = encoder.singleValueContainer()
        try c.encode(value)
    }
}
