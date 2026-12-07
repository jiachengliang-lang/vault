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

    var body: some View {
        if model.session != nil {
            CheckoutView()
        } else {
            SignInView()
        }
    }
}
