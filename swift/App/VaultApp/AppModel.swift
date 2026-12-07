import Foundation
import Observation
import VaultKit

/// The app's state: who is signed in, and the client and checkout coordinator
/// for them.
@MainActor
@Observable
final class AppModel {
    private(set) var session: SessionToken?
    var serverURL: String

    private(set) var coordinator: CheckoutCoordinator?
    private(set) var client: VaultClient?

    /// Payments a previous run left unfinished that have now been resolved, to
    /// tell the person about once.
    var notices: [Notice] = []

    /// Payments too old to finish without asking (see CheckoutFreshnessPolicy).
    var stale: [CheckoutRecord] = []

    struct Notice: Identifiable, Hashable {
        let id = UUID()
        let text: String
        let ticket: String
    }

    init() {
        serverURL = UserDefaults.standard.string(forKey: "serverURL") ?? "http://localhost:8080"
        #if DEBUG
        // Development only: `simctl launch` with VAULT_TOKEN and VAULT_SERVER in
        // the environment signs straight in, so the app can be driven from a
        // script. Compiled out of release builds.
        let env = ProcessInfo.processInfo.environment
        if let raw = env["VAULT_TOKEN"], let server = env["VAULT_SERVER"],
           (try? signIn(token: raw, server: server)) != nil {
            return
        }
        #endif
        if let raw = Keychain.load(), let token = try? SessionToken(raw) {
            start(token)
        }
    }

    // MARK: Session

    func signIn(token raw: String, server: String) throws(SignInProblem) {
        guard let url = URL(string: server), url.scheme == "http" || url.scheme == "https", url.host != nil else {
            throw .badServer
        }
        let token: SessionToken
        do { token = try SessionToken(raw) } catch { throw .token(error) }
        serverURL = server
        UserDefaults.standard.set(server, forKey: "serverURL")
        Keychain.save(token.raw)
        start(token)
    }

    func signOut() {
        Keychain.delete()
        session = nil
        coordinator = nil
        client = nil
        notices = []
        stale = []
    }

    enum SignInProblem: Error {
        case badServer
        case token(SessionToken.Problem)

        var message: String {
            switch self {
            case .badServer: "Enter the gateway's address, like http://localhost:8080."
            case .token(.notAToken): "That doesn't look like a token: it should have three parts separated by dots."
            case .token(.unreadable): "That token can't be read. Copy the whole token and try again."
            case .token(.missingClaims): "That token is missing a user ID or an expiry time."
            case .token(.expired): "That token has expired. Make a new one and try again."
            }
        }
    }

    private func start(_ token: SessionToken) {
        session = token
        let client = VaultClient(baseURL: URL(string: serverURL)!, token: { token.raw })
        // Application Support is backed up and survives app updates, which is
        // what a record that must outlive a crash needs. Not Caches: the system
        // may empty that under storage pressure.
        let directory = URL.applicationSupportDirectory.appendingPathComponent("checkouts", isDirectory: true)
        self.client = client
        guard let store = try? FileCheckoutStore(directory: directory) else { return }
        coordinator = CheckoutCoordinator(userID: token.userID, client: client, store: store)
    }

    // MARK: Pending payments

    /// Finish what a previous run left in flight, and gather what to tell the
    /// person. Safe to call as often as the app likes.
    func resolvePending() async {
        guard let coordinator else { return }
        guard let resolutions = try? await coordinator.resolvePending() else { return }
        for r in resolutions { absorb(r) }
    }

    func confirm(_ record: CheckoutRecord) async {
        stale.removeAll { $0.key == record.key }
        guard let coordinator, let r = try? await coordinator.confirmStale(key: record.key) else { return }
        absorb(r)
    }

    func dismiss(_ record: CheckoutRecord) async {
        stale.removeAll { $0.key == record.key }
        try? await coordinator?.dismissStale(key: record.key)
    }

    private func absorb(_ resolution: CheckoutResolution) {
        switch resolution {
        case .completed(let record, let result):
            let amount = record.amount.usd
            notices.append(Notice(
                text: result.wasReplayed
                    ? "Your \(amount) payment from earlier went through. You were charged once."
                    : "Your \(amount) payment from earlier is complete.",
                ticket: record.key.ticketNumber))
        case .declined(let record, _), .abandoned(let record, _):
            notices.append(Notice(
                text: "Your \(record.amount.usd) payment from earlier didn't go through. Nothing was charged.",
                ticket: record.key.ticketNumber))
        case .needsConfirmation(let record):
            if !stale.contains(where: { $0.key == record.key }) { stale.append(record) }
        case .stillPending:
            break // tried again; it stays pending and the next foreground tries once more
        }
    }
}

extension IdempotencyKey {
    /// The number printed on a payment's ticket: the key's first 8 hex
    /// characters, in two groups ("8CC1-C7D5"), as on the web client.
    var ticketNumber: String {
        let hex = value.replacingOccurrences(of: "-", with: "").prefix(8).uppercased()
        return "\(hex.prefix(4))-\(hex.dropFirst(4))"
    }
}
