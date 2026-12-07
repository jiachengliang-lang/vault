import Foundation
import Security

/// The session token, kept in the Keychain rather than in UserDefaults or a file:
/// it is a bearer credential, so anything that can read it can pay as this person.
///
/// `AfterFirstUnlockThisDeviceOnly` matches the checkout store's file protection:
/// readable while the screen is locked (so resolving a pending payment in the
/// background works), never synced to iCloud or restored onto another device.
enum Keychain {
    private static let service = "dev.vault.app"
    private static let account = "session-token"

    private static var query: [String: Any] {
        [kSecClass as String: kSecClassGenericPassword,
         kSecAttrService as String: service,
         kSecAttrAccount as String: account]
    }

    static func save(_ token: String) {
        SecItemDelete(query as CFDictionary)
        var item = query
        item[kSecValueData as String] = Data(token.utf8)
        item[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        SecItemAdd(item as CFDictionary, nil)
    }

    static func load() -> String? {
        var q = query
        q[kSecReturnData as String] = true
        q[kSecMatchLimit as String] = kSecMatchLimitOne
        var out: CFTypeRef?
        guard SecItemCopyMatching(q as CFDictionary, &out) == errSecSuccess,
              let data = out as? Data else { return nil }
        return String(data: data, encoding: .utf8)
    }

    static func delete() {
        SecItemDelete(query as CFDictionary)
    }
}
