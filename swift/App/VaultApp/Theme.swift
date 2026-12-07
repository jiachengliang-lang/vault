import SwiftUI
import UIKit
import VaultKit

/// The web client's claim-ticket palette, as light/dark pairs: a deep teal shell,
/// white paper, and ticket orange only for Pay and ticket numbers.
enum Theme {
    static let shell = Color(light: 0x10393F, dark: 0x0A2C31)
    static let shellText = Color(light: 0xF0F7F5, dark: 0xE5F0EE)
    static let shellMuted = Color(light: 0xA8C8C3, dark: 0x9CC3BD)
    static let ground = Color(light: 0xEAF2F0, dark: 0x0B191B)
    static let paper = Color(light: 0xFFFFFF, dark: 0x132729)
    static let sunken = Color(light: 0xF2F7F6, dark: 0x0F2123)
    static let ink = Color(light: 0x0F2A2E, dark: 0xE5F0EE)
    static let muted = Color(light: 0x48636A, dark: 0x9FBBB7)
    static let hairline = Color(light: 0xC4D6D2, dark: 0x29444A)
    static let accent = Color(light: 0xC2410C, dark: 0xFF8F5A)
    static let accentText = Color(light: 0xFFFFFF, dark: 0x1F0C02)
    static let ticket = Color(light: 0xFFE9D9, dark: 0x3B2216)
    static let ticketInk = Color(light: 0x9A3412, dark: 0xFFB48C)
    static let success = Color(light: 0x17663A, dark: 0x6FD08F)
    static let successBg = Color(light: 0xE2F3E8, dark: 0x12301F)
    static let danger = Color(light: 0xB42318, dark: 0xFF8A80)
    static let dangerBg = Color(light: 0xFDECEA, dark: 0x3A1714)
    static let warning = Color(light: 0x855600, dark: 0xF0B955)
    static let warningBg = Color(light: 0xFBF0D9, dark: 0x352710)
}

extension Color {
    init(light: UInt32, dark: UInt32) {
        self.init(uiColor: UIColor { traits in
            let hex = traits.userInterfaceStyle == .dark ? dark : light
            return UIColor(red: CGFloat((hex >> 16) & 0xFF) / 255,
                           green: CGFloat((hex >> 8) & 0xFF) / 255,
                           blue: CGFloat(hex & 0xFF) / 255, alpha: 1)
        })
    }
}

extension Money {
    /// Dollars as the web client writes them ("$10.00"), whatever the device's
    /// region: the gateway only charges USD, and "US$10.00" on one screen next
    /// to "$10.00" on another reads like two different amounts.
    var usd: String { formatted(currencyCode: "USD", locale: Locale(identifier: "en_US")) }
}

/// Money set the way the web client sets it: dollars in full, cents small and
/// raised. VoiceOver reads the plain amount.
struct MoneyText: View {
    let money: Money
    var size: CGFloat = 44

    var body: some View {
        let text = money.formatted(currencyCode: "USD", locale: Locale(identifier: "en_US"))
        let dot = text.lastIndex(of: ".") ?? text.endIndex
        let whole = String(text[..<dot])
        let cents = dot < text.endIndex ? String(text[text.index(after: dot)...]) : ""
        (Text(whole).font(.system(size: size, weight: .bold, design: .rounded))
         + Text(cents).font(.system(size: size * 0.5, weight: .bold, design: .rounded))
            .baselineOffset(size * 0.36))
            .monospacedDigit()
            .accessibilityLabel(text)
    }
}

/// A claim ticket: a punched semicircular notch at each end of the perforation
/// that separates the body from the stub.
struct TicketShape: Shape {
    var stubWidth: CGFloat
    var notch: CGFloat = 11
    var corner: CGFloat = 16

    func path(in rect: CGRect) -> Path {
        let x = rect.maxX - stubWidth
        var p = Path(roundedRect: rect, cornerRadius: corner)
        p.addEllipse(in: CGRect(x: x - notch, y: rect.minY - notch, width: notch * 2, height: notch * 2))
        p.addEllipse(in: CGRect(x: x - notch, y: rect.maxY - notch, width: notch * 2, height: notch * 2))
        return p
    }
}

/// The ticket: a paper body and an orange stub with a label and a number.
struct TicketView<Content: View>: View {
    let stubLabel: String
    let number: String
    @ViewBuilder var content: Content
    private let stubWidth: CGFloat = 112

    var body: some View {
        HStack(spacing: 0) {
            VStack(alignment: .leading, spacing: 10) { content }
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(20)
                // Fill the full height, so the body and the stub line up top
                // and bottom whichever is taller.
                .frame(maxHeight: .infinity, alignment: .top)
                .background(Theme.paper)
            VStack(spacing: 4) {
                Text(stubLabel.uppercased()).font(.caption.weight(.bold)).tracking(0.8)
                Text(number).font(.system(.body, design: .monospaced).weight(.semibold))
                    .minimumScaleFactor(0.7).lineLimit(1)
            }
            .foregroundStyle(Theme.ticketInk)
            .frame(width: stubWidth)
            .frame(maxHeight: .infinity)
            .background(Theme.ticket)
            .overlay(alignment: .leading) {
                Rectangle().fill(.clear).frame(width: 2)
                    .overlay(Line().stroke(Theme.ticketInk.opacity(0.45),
                                           style: StrokeStyle(lineWidth: 2, dash: [6, 5])))
            }
            .accessibilityElement(children: .combine)
        }
        .fixedSize(horizontal: false, vertical: true)
        .clipShape(TicketShape(stubWidth: stubWidth), style: FillStyle(eoFill: true))
        .shadow(color: .black.opacity(0.12), radius: 10, y: 5)
    }

    private struct Line: Shape {
        func path(in rect: CGRect) -> Path {
            var p = Path(); p.move(to: CGPoint(x: rect.midX, y: rect.minY)); p.addLine(to: CGPoint(x: rect.midX, y: rect.maxY)); return p
        }
    }
}

/// The top of a tab: the teal band with the wordmark, sign out, a title and
/// one sentence on what the screen is for. The first card overlaps its edge.
struct ShellHeader: View {
    @Environment(AppModel.self) private var model
    let title: String
    let lead: String

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                Wordmark()
                Spacer()
                Button("Sign out") { model.signOut() }
                    .font(.subheadline.weight(.semibold)).foregroundStyle(Theme.shellText)
                    .padding(.horizontal, 14).padding(.vertical, 7)
                    .overlay(Capsule().stroke(Theme.shellMuted.opacity(0.5)))
            }
            Text(title)
                .font(.system(size: 34, weight: .bold, design: .rounded))
                .foregroundStyle(Theme.shellText).padding(.top, 16)
                .accessibilityAddTraits(.isHeader)
            Text(lead).foregroundStyle(Theme.shellMuted)
        }
        .padding(.horizontal, 20).padding(.top, 8).padding(.bottom, 64)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Theme.shell)
    }
}

extension View {
    /// Teal behind the status bar and any pull-down overscroll, the page colour
    /// below, so the header reads as running off the top of the screen.
    func shellBackground() -> some View {
        background {
            VStack(spacing: 0) { Theme.shell.frame(height: 320); Theme.ground }.ignoresSafeArea()
        }
    }
}

/// An order status as a word and a dot, never colour alone.
struct StatusTag: View {
    let status: OrderStatus
    var body: some View {
        let (text, fg, bg): (String, Color, Color) = switch status {
        case .paid: ("Paid", Theme.success, Theme.successBg)
        case .failed: ("Declined", Theme.danger, Theme.dangerBg)
        case .pending: ("Pending", Theme.warning, Theme.warningBg)
        case .unknown(let raw): (raw.capitalized, Theme.muted, Theme.sunken)
        }
        HStack(spacing: 6) {
            Circle().fill(fg).frame(width: 6, height: 6)
            Text(text).font(.subheadline.weight(.semibold))
        }
        .foregroundStyle(fg)
        .padding(.horizontal, 10).padding(.vertical, 4)
        .background(bg, in: Capsule())
    }
}
