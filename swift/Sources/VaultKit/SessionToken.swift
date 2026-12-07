import Foundation

/// A signed-in session: the bearer token and the two claims the client needs
/// from it.
///
/// The client never verifies the signature -- only the gateway can, and it
/// checks every request -- so a forged token gets nowhere. The client reads the
/// claims for two reasons: `userID` scopes durable checkout records (idempotency
/// is unique per user), and `expiresAt` lets the app ask for a new token before
/// requests start failing with 401.
public struct SessionToken: Sendable, Hashable {
    public let raw: String
    /// The token's `sub` claim: the user's ID.
    public let userID: String
    /// The token's `exp` claim.
    public let expiresAt: Date

    public enum Problem: Error, Sendable, Equatable {
        case notAToken          // not three dot-separated parts
        case unreadable         // the middle part is not base64url JSON
        case missingClaims      // no `sub` or no `exp`
        case expired
    }

    /// Parse and check a pasted token. Whitespace around it (a trailing newline
    /// from a terminal copy) is ignored.
    public init(_ raw: String, now: Date = Date()) throws(Problem) {
        let trimmed = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        let parts = trimmed.split(separator: ".", omittingEmptySubsequences: false)
        guard parts.count == 3, !parts[1].isEmpty else { throw .notAToken }

        var b64 = parts[1].replacingOccurrences(of: "-", with: "+").replacingOccurrences(of: "_", with: "/")
        b64 += String(repeating: "=", count: (4 - b64.count % 4) % 4)
        guard let data = Data(base64Encoded: b64),
              let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any]
        else { throw .unreadable }

        guard let sub = json["sub"] as? String, !sub.isEmpty,
              let exp = (json["exp"] as? NSNumber)?.doubleValue
        else { throw .missingClaims }

        let expiresAt = Date(timeIntervalSince1970: exp)
        guard expiresAt > now else { throw .expired }

        self.raw = trimmed
        self.userID = sub
        self.expiresAt = expiresAt
    }

    public func isExpired(at now: Date = Date()) -> Bool { expiresAt <= now }
}
