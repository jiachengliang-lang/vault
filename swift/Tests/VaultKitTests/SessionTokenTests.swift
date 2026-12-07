import Foundation
import Testing
@testable import VaultKit

@Suite("Session token")
struct SessionTokenTests {
    private let now = Date(timeIntervalSince1970: 1_800_000_000)

    /// An unsigned token with the given claims; the client only reads claims.
    private func token(_ claims: [String: Any]) -> String {
        func b64url(_ d: Data) -> String {
            d.base64EncodedString().replacingOccurrences(of: "+", with: "-")
                .replacingOccurrences(of: "/", with: "_").replacingOccurrences(of: "=", with: "")
        }
        let header = b64url(try! JSONSerialization.data(withJSONObject: ["alg": "HS256"]))
        let body = b64url(try! JSONSerialization.data(withJSONObject: claims))
        return "\(header).\(body).sig"
    }

    @Test("reads the user ID and expiry")
    func readsClaims() throws {
        let t = try SessionToken(token(["sub": "8f14e45f-ceea-467a-a8a3-4a3c0e2b1d7c", "exp": 1_800_003_600]), now: now)
        #expect(t.userID == "8f14e45f-ceea-467a-a8a3-4a3c0e2b1d7c")
        #expect(t.expiresAt == Date(timeIntervalSince1970: 1_800_003_600))
        #expect(!t.isExpired(at: now))
    }

    @Test("ignores the whitespace a terminal copy leaves around it")
    func trims() throws {
        let raw = token(["sub": "u", "exp": 1_800_003_600])
        #expect(try SessionToken("  \(raw)\n", now: now).raw == raw)
    }

    @Test("rejects what is not a usable token", arguments: [
        ("hello", SessionToken.Problem.notAToken),
        ("a.!!!.c", .unreadable),
    ])
    func rejectsJunk(raw: String, problem: SessionToken.Problem) {
        #expect(throws: problem) { try SessionToken(raw, now: self.now) }
    }

    @Test("rejects a token without a subject or an expiry")
    func rejectsMissingClaims() {
        #expect(throws: SessionToken.Problem.missingClaims) {
            try SessionToken(token(["exp": 1_800_003_600]), now: now)
        }
        #expect(throws: SessionToken.Problem.missingClaims) {
            try SessionToken(token(["sub": "u"]), now: now)
        }
    }

    @Test("rejects an expired token")
    func rejectsExpired() {
        #expect(throws: SessionToken.Problem.expired) {
            try SessionToken(token(["sub": "u", "exp": 1_799_999_999]), now: now)
        }
    }
}
