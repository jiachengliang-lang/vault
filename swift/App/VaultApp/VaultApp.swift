import SwiftUI

@main
struct VaultApp: App {
    @State private var model = AppModel()
    @Environment(\.scenePhase) private var scenePhase

    var body: some Scene {
        WindowGroup {
            RootView()
                .environment(model)
                // Finish whatever a previous run left in flight: on launch, and
                // whenever the app comes back to the foreground (the network
                // may be back, or the person just signed in again).
                .task { await model.resolvePending() }
                .onChange(of: scenePhase) { _, phase in
                    if phase == .active { Task { await model.resolvePending() } }
                }
        }
    }
}

struct RootView: View {
    @Environment(AppModel.self) private var model
    @State private var tab = Self.initialTab

    enum AppTab { case checkout, orders }

    /// Development only: VAULT_TAB=orders starts on the Orders tab, so a script
    /// can screenshot it (simctl cannot tap). Always Checkout in release builds.
    private static var initialTab: AppTab {
        #if DEBUG
        if ProcessInfo.processInfo.environment["VAULT_TAB"] == "orders" { return .orders }
        #endif
        return .checkout
    }

    var body: some View {
        if model.session != nil {
            // .tabItem rather than iOS 18's Tab, so the app still runs on iOS 17.
            TabView(selection: $tab) {
                CheckoutView().tabItem { Label("Checkout", systemImage: "creditcard") }.tag(AppTab.checkout)
                OrdersView().tabItem { Label("Orders", systemImage: "ticket") }.tag(AppTab.orders)
            }
            .tint(Theme.accent)
        } else {
            SignInView()
        }
    }
}
