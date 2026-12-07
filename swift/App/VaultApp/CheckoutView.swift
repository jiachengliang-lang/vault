import SwiftUI
import VaultKit

struct CheckoutView: View {
    @Environment(AppModel.self) private var model
    @State private var amountText = ""
    @State private var fieldProblem: String?
    @State private var phase: Phase = .idle
    @FocusState private var amountFocused: Bool

    /// What the ticket area shows. The key is minted when Pay is pressed and
    /// held here, so the ticket number shows at once and "Try again" resends it.
    enum Phase {
        case idle
        case paying(IdempotencyKey, Money)
        case done(IdempotencyKey, CheckoutResult)
        case declined(IdempotencyKey, Money)
        case failed(IdempotencyKey, Money, String)
    }

    #if DEBUG
    @MainActor private static var autoPaid = false
    #endif

    private static let quick: [(Int64, String?)] = [(500, nil), (2500, nil), (10000, nil), (2_000_000, "declines")]

    var body: some View {
        @Bindable var model = model
        ScrollView {
            VStack(alignment: .leading, spacing: 0) {
                header
                VStack(spacing: 20) {
                    ForEach(model.notices) { notice in
                        NoticeCard(notice: notice) { model.notices.removeAll { $0.id == notice.id } }
                    }
                    payCard
                    ticketArea
                }
                .padding(.horizontal, 16)
                .offset(y: -44)
            }
        }
        .scrollDismissesKeyboard(.interactively)
        // Teal behind the status bar and any pull-down overscroll, the page
        // colour below: the header reads as running off the top of the screen.
        .background {
            VStack(spacing: 0) { Theme.shell.frame(height: 320); Theme.ground }.ignoresSafeArea()
        }
        #if DEBUG
        // Development only: launched with VAULT_PAY=<amount> in the environment
        // (`simctl launch` passes SIMCTL_CHILD_VAULT_PAY through), the screen
        // presses Pay once, so a script can drive a checkout: simctl cannot tap.
        // Never in a release build, where nothing but a person may start a
        // payment.
        .task {
            guard let amount = ProcessInfo.processInfo.environment["VAULT_PAY"], !Self.autoPaid else { return }
            Self.autoPaid = true
            amountText = amount
            await pay()
        }
        #endif
        .sheet(item: Binding(get: { model.stale.first }, set: { _ in })) { record in
            StaleSheet(record: record)
                .presentationDetents([.medium])
                .interactiveDismissDisabled()
        }
    }

    private var header: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                Wordmark()
                Spacer()
                Button("Sign out") { model.signOut() }
                    .font(.subheadline.weight(.semibold)).foregroundStyle(Theme.shellText)
                    .padding(.horizontal, 14).padding(.vertical, 7)
                    .overlay(Capsule().stroke(Theme.shellMuted.opacity(0.5)))
            }
            Text("Checkout")
                .font(.system(size: 34, weight: .bold, design: .rounded))
                .foregroundStyle(Theme.shellText).padding(.top, 16)
                .accessibilityAddTraits(.isHeader)
            Text("Every payment gets a numbered ticket. If something fails on the way, trying again keeps the same ticket, so you can't be charged twice.")
                .foregroundStyle(Theme.shellMuted)
        }
        .padding(.horizontal, 20).padding(.top, 8).padding(.bottom, 64)
        .frame(maxWidth: .infinity, alignment: .leading)
        // The teal runs up under the status bar, so the top of the screen is
        // one colour rather than a pale strip above the header.
        .background(Theme.shell)
    }

    private var payCard: some View {
        let preview = try? Money(parsing: amountText)
        return VStack(alignment: .leading, spacing: 16) {
            VStack(alignment: .leading, spacing: 6) {
                Text("Amount (USD)").font(.subheadline.weight(.semibold))
                HStack(spacing: 6) {
                    Text("$").font(.system(size: 30, weight: .bold, design: .rounded)).foregroundStyle(Theme.muted)
                    TextField("0.00", text: $amountText)
                        .keyboardType(.decimalPad)
                        .focused($amountFocused)
                        .font(.system(size: 40, weight: .bold, design: .rounded))
                        .monospacedDigit()
                        .onChange(of: amountText) { fieldProblem = nil }
                        .accessibilityLabel("Amount in US dollars")
                }
                .padding(.horizontal, 14).padding(.vertical, 8)
                .background(Theme.paper, in: RoundedRectangle(cornerRadius: 12))
                .overlay(RoundedRectangle(cornerRadius: 12)
                    .stroke(fieldProblem == nil ? (amountFocused ? Theme.accent : Theme.hairline) : Theme.danger,
                            lineWidth: 1.5))
                if let fieldProblem {
                    Label(fieldProblem, systemImage: "xmark.circle")
                        .font(.subheadline.weight(.semibold)).foregroundStyle(Theme.danger)
                } else {
                    Text("The test payment provider declines anything over $10,000.")
                        .font(.footnote).foregroundStyle(Theme.muted)
                }
            }
            FlowLayout(spacing: 8) {
                ForEach(Self.quick, id: \.0) { cents, note in
                    Button {
                        amountText = String(format: "%.2f", Double(cents) / 100)
                    } label: {
                        HStack(spacing: 4) {
                            Text(Money(cents: cents).formatted(locale: Locale(identifier: "en_US"))
                                .replacingOccurrences(of: ".00", with: "")).fontWeight(.bold)
                            if let note { Text(note).foregroundStyle(Theme.muted) }
                        }
                        .font(.subheadline)
                        .lineLimit(1).fixedSize()
                        .padding(.horizontal, 12).padding(.vertical, 7)
                        .background(Theme.sunken, in: Capsule())
                        .overlay(Capsule().stroke(Theme.hairline))
                    }
                    .buttonStyle(.plain)
                    .disabled(isPaying)
                }
            }
            HStack(alignment: .firstTextBaseline) {
                Text("Total").font(.headline)
                Spacer()
                if let preview { MoneyText(money: preview, size: 26) } else { Text("—").font(.title2.weight(.bold)) }
            }
            .padding(.horizontal, 14).padding(.vertical, 10)
            .background(Theme.sunken, in: RoundedRectangle(cornerRadius: 12))
            Button {
                Task { await pay() }
            } label: {
                if isPaying { ProgressView().tint(Theme.accentText) } else { Text("Pay") }
            }
            .buttonStyle(PillButtonStyle(enabled: !isPaying))
            .disabled(isPaying)
        }
        .foregroundStyle(Theme.ink)
        .padding(20)
        .background(Theme.paper, in: RoundedRectangle(cornerRadius: 16))
        .overlay(RoundedRectangle(cornerRadius: 16).stroke(Theme.hairline))
        .shadow(color: .black.opacity(0.08), radius: 10, y: 4)
    }

    @ViewBuilder private var ticketArea: some View {
        switch phase {
        case .idle:
            TicketView(stubLabel: "Ticket", number: "····-····") {
                Label("Your ticket prints here", systemImage: "ticket").font(.headline).foregroundStyle(Theme.ink)
                Text("Pay any amount and you'll get a numbered ticket for it.").foregroundStyle(Theme.muted)
            }
        case .paying(let key, let amount):
            TicketView(stubLabel: "Ticket", number: key.ticketNumber) {
                HStack(spacing: 10) { ProgressView(); Text("Paying \(amount.usd)…").font(.headline) }
                    .foregroundStyle(Theme.ink)
                Text("If the connection drops, the app retries with this same ticket.").foregroundStyle(Theme.muted)
            }
        case .done(let key, let result):
            TicketView(stubLabel: "Ticket", number: key.ticketNumber) {
                HStack {
                    Text("Payment complete").font(.title3.weight(.bold))
                        .lineLimit(1).minimumScaleFactor(0.8)
                    Spacer()
                    StatusTag(status: result.order.status)
                }
                MoneyText(money: result.order.amount)
                if result.wasReplayed {
                    Text("This is the same payment as your earlier attempt, so you were charged only once.")
                        .foregroundStyle(Theme.muted)
                }
                Text("Order \(result.order.id)").font(.system(.caption, design: .monospaced)).foregroundStyle(Theme.muted)
            }
            .foregroundStyle(Theme.ink)
        case .declined(let key, let amount):
            TicketView(stubLabel: "Ticket", number: key.ticketNumber) {
                HStack {
                    Text("Payment declined").font(.title3.weight(.bold))
                    Spacer()
                    StatusTag(status: .failed)
                }
                MoneyText(money: amount)
                Text("The card was declined, so nothing was charged.").foregroundStyle(Theme.muted)
            }
            .foregroundStyle(Theme.ink)
        case .failed(let key, _, let message):
            VStack(alignment: .leading, spacing: 12) {
                Label("Payment didn't go through", systemImage: "xmark.circle").font(.headline)
                    .foregroundStyle(Theme.danger)
                Text(message).foregroundStyle(Theme.ink)
                HStack {
                    Button("Try again") { Task { await retry(key) } }
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(Theme.ink)
                        .padding(.horizontal, 16).padding(.vertical, 9)
                        .background(Theme.paper, in: Capsule()).overlay(Capsule().stroke(Theme.hairline))
                    Text("Keeps ticket \(Text(key.ticketNumber).font(.system(.subheadline, design: .monospaced).weight(.semibold)))")
                        .font(.subheadline).foregroundStyle(Theme.muted)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(16)
            .background(Theme.dangerBg, in: RoundedRectangle(cornerRadius: 16))
            .overlay(RoundedRectangle(cornerRadius: 16).stroke(Theme.danger.opacity(0.3)))
        }
    }

    private var isPaying: Bool { if case .paying = phase { true } else { false } }

    // MARK: Actions

    private func pay() async {
        guard !isPaying, let coordinator = model.coordinator else { return }
        let amount: Money
        do { amount = try Money(parsing: amountText) } catch { fieldProblem = error.description; return }
        amountFocused = false
        let key = IdempotencyKey.generate()   // a new payment: an explicit, one-time act
        phase = .paying(key, amount)
        do {
            let result = try await coordinator.checkout(amount: amount, key: key)
            amountText = ""
            phase = .done(key, result)
        } catch {
            phase = outcome(of: error, key: key, amount: amount)
        }
    }

    private func retry(_ key: IdempotencyKey) async {
        guard case .failed(_, let amount, _) = phase, let coordinator = model.coordinator else { return }
        phase = .paying(key, amount)
        do {
            switch try await coordinator.retry(key: key) {
            case .completed(_, let result)?: amountText = ""; phase = .done(key, result)
            case .declined?: phase = .declined(key, amount)
            case .abandoned(_, let reason)?: phase = .failed(key, amount, "This payment can't be completed (\(reason)). Nothing was charged.")
            case .stillPending(_, let error)?: phase = outcome(of: error, key: key, amount: amount)
            case .needsConfirmation?, nil: phase = .idle
            }
        } catch {
            phase = outcome(of: error, key: key, amount: amount)
        }
    }

    /// What a failed payment means for the person, in words.
    private func outcome(of error: any Error, key: IdempotencyKey, amount: Money) -> Phase {
        guard let e = error as? VaultError else {
            return .failed(key, amount, "The payment couldn't be saved on this device, so it wasn't sent. Nothing was charged.")
        }
        switch e {
        case .declined: return .declined(key, amount)
        case .transport, .unavailable, .inProgress, .rateLimited:
            return .failed(key, amount, "The payment service isn't responding right now. It's safe to try again: you won't be charged twice.")
        case .unauthenticated:
            return .failed(key, amount, "Your session has expired. Sign in again; this payment is kept and finishes after you do.")
        case .badRequest(let m), .keyConflict(let m), .notFound(let m):
            return .failed(key, amount, m)
        case .unexpectedResponse:
            return .failed(key, amount, "The server's answer couldn't be read. It's safe to try again: you won't be charged twice.")
        }
    }
}

struct NoticeCard: View {
    let notice: AppModel.Notice
    let dismiss: () -> Void
    var body: some View {
        HStack(alignment: .top, spacing: 10) {
            Image(systemName: "checkmark.circle").foregroundStyle(Theme.success).font(.title3)
            VStack(alignment: .leading, spacing: 4) {
                Text(notice.text).foregroundStyle(Theme.ink)
                Text("Ticket \(notice.ticket)").font(.system(.footnote, design: .monospaced)).foregroundStyle(Theme.ticketInk)
            }
            Spacer(minLength: 0)
            Button(action: dismiss) { Image(systemName: "xmark").foregroundStyle(Theme.muted) }
                .accessibilityLabel("Dismiss")
        }
        .padding(14)
        .background(Theme.paper, in: RoundedRectangle(cornerRadius: 16))
        .overlay(RoundedRectangle(cornerRadius: 16).stroke(Theme.success.opacity(0.35)))
    }
}

/// A payment too old to finish without asking (CheckoutFreshnessPolicy).
struct StaleSheet: View {
    @Environment(AppModel.self) private var model
    let record: CheckoutRecord

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            Text("Finish this payment?").font(.title2.weight(.bold))
            Text("A \(record.amount.usd) payment from \(record.startedAt.formatted(date: .abbreviated, time: .shortened)) never got an answer. If it already went through, finishing it won't charge you again. If it didn't, finishing it charges you now.")
                .foregroundStyle(Theme.muted)
            Text("Ticket \(record.key.ticketNumber)").font(.system(.subheadline, design: .monospaced).weight(.semibold))
                .foregroundStyle(Theme.ticketInk)
            Spacer()
            Button("Pay \(record.amount.usd)") { Task { await model.confirm(record) } }
                .buttonStyle(PillButtonStyle())
            Button("Don't pay") { Task { await model.dismiss(record) } }
                .font(.headline).frame(maxWidth: .infinity, minHeight: 44).foregroundStyle(Theme.ink)
        }
        .padding(24)
        .background(Theme.ground)
    }
}

/// Lays its children out left to right, starting a new row when one would not
/// fit: the quick-amount chips on a narrow phone wrap whole instead of breaking
/// "$20,000" across two lines.
struct FlowLayout: Layout {
    var spacing: CGFloat = 8

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let rows = rows(for: subviews, width: proposal.width ?? .infinity)
        let height = rows.map(\.height).reduce(0, +) + spacing * CGFloat(max(0, rows.count - 1))
        let width = rows.map(\.width).max() ?? 0
        return CGSize(width: proposal.width ?? width, height: height)
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        var y = bounds.minY
        for row in rows(for: subviews, width: bounds.width) {
            var x = bounds.minX
            for i in row.indices {
                let size = subviews[i].sizeThatFits(.unspecified)
                subviews[i].place(at: CGPoint(x: x, y: y + (row.height - size.height) / 2),
                                  proposal: ProposedViewSize(size))
                x += size.width + spacing
            }
            y += row.height + spacing
        }
    }

    private struct Row { var indices: [Int] = []; var width: CGFloat = 0; var height: CGFloat = 0 }

    private func rows(for subviews: Subviews, width: CGFloat) -> [Row] {
        var rows: [Row] = [Row()]
        for (i, view) in subviews.enumerated() {
            let size = view.sizeThatFits(.unspecified)
            if !rows[rows.count - 1].indices.isEmpty, rows[rows.count - 1].width + spacing + size.width > width {
                rows.append(Row())
            }
            var row = rows[rows.count - 1]
            row.width += (row.indices.isEmpty ? 0 : spacing) + size.width
            row.height = max(row.height, size.height)
            row.indices.append(i)
            rows[rows.count - 1] = row
        }
        return rows
    }
}
