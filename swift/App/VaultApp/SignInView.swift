import SwiftUI
import VaultKit

struct SignInView: View {
    @Environment(AppModel.self) private var model
    @State private var token = ""
    @State private var server = ""
    @State private var problem: String?

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 0) {
                VStack(alignment: .leading, spacing: 8) {
                    Wordmark()
                    Text("Sign in")
                        .font(.system(size: 34, weight: .bold, design: .rounded))
                        .foregroundStyle(Theme.shellText)
                        .padding(.top, 20)
                        .accessibilityAddTraits(.isHeader)
                    Text("Vault has no login service: tokens come from `go run ./cmd/tokengen`. Paste one below. It's kept in the Keychain on this device only.")
                        .foregroundStyle(Theme.shellMuted)
                }
                .padding(.horizontal, 20).padding(.top, 12).padding(.bottom, 72)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(Theme.shell)

                VStack(alignment: .leading, spacing: 18) {
                    field("Gateway") {
                        TextField("http://localhost:8080", text: $server)
                            .textInputAutocapitalization(.never).autocorrectionDisabled()
                            .keyboardType(.URL)
                    }
                    field("Access token") {
                        TextField("eyJhbGciOi…", text: $token, axis: .vertical)
                            .lineLimit(4...6)
                            .font(.system(.footnote, design: .monospaced))
                            .textInputAutocapitalization(.never).autocorrectionDisabled()
                    }
                    if let problem {
                        Label(problem, systemImage: "xmark.circle")
                            .font(.subheadline.weight(.semibold)).foregroundStyle(Theme.danger)
                    }
                    Button("Sign in") {
                        do throws(AppModel.SignInProblem) {
                            try model.signIn(token: token, server: server)
                        } catch {
                            problem = error.message
                        }
                    }
                    .buttonStyle(PillButtonStyle())
                }
                .padding(20)
                .background(Theme.paper, in: RoundedRectangle(cornerRadius: 16))
                .shadow(color: .black.opacity(0.08), radius: 10, y: 4)
                .padding(.horizontal, 16)
                .offset(y: -52)
            }
        }
        // Teal behind the status bar and any pull-down overscroll, the page
        // colour below: the header reads as running off the top of the screen.
        .background {
            VStack(spacing: 0) { Theme.shell.frame(height: 320); Theme.ground }.ignoresSafeArea()
        }
        .onAppear { if server.isEmpty { server = model.serverURL } }
    }

    private func field<C: View>(_ label: String, @ViewBuilder _ control: () -> C) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(label).font(.subheadline.weight(.semibold)).foregroundStyle(Theme.ink)
            control()
                .padding(12)
                .background(Theme.paper, in: RoundedRectangle(cornerRadius: 12))
                .overlay(RoundedRectangle(cornerRadius: 12).stroke(Theme.hairline, lineWidth: 1.5))
        }
    }
}

struct Wordmark: View {
    var body: some View {
        HStack(spacing: 8) {
            Image(systemName: "ticket").rotationEffect(.degrees(-12)).foregroundStyle(Theme.ticketInk.opacity(0.9))
            Text("Vault").font(.title3.weight(.bold))
        }
        .foregroundStyle(Theme.shellText)
        .accessibilityElement(children: .combine)
    }
}

/// The one orange thing on a screen: the action the screen exists for.
struct PillButtonStyle: ButtonStyle {
    var enabled = true
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.headline)
            .frame(maxWidth: .infinity, minHeight: 50)
            .foregroundStyle(Theme.accentText)
            .background(Theme.accent.opacity(enabled ? 1 : 0.55), in: Capsule())
            .scaleEffect(configuration.isPressed ? 0.98 : 1)
            .animation(.easeOut(duration: 0.12), value: configuration.isPressed)
    }
}
