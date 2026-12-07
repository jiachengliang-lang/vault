import SwiftUI
import VaultKit

/// One order: its ticket and how far it got. Opened from the list, it shows
/// the order it was given at once; a pending one is checked every 2 seconds
/// until it settles, and a paid or declined one is never re-fetched, since it
/// cannot change again.
struct OrderDetailView: View {
    @Environment(AppModel.self) private var model
    @State private var order: Order
    @State private var problem: String?

    static let pollInterval: Duration = .seconds(2)

    init(order: Order) { _order = State(initialValue: order) }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                TicketView(stubLabel: "Order", number: order.shortNumber) {
                    HStack(alignment: .firstTextBaseline) {
                        MoneyText(money: order.amount)
                        Spacer()
                        StatusTag(status: order.status)
                    }
                    OrderProgressView(status: order.status)
                    if order.status == .pending {
                        HStack(spacing: 8) {
                            ProgressView()
                            Text("Waiting for the payment to finish. This updates on its own.")
                        }
                        .font(.subheadline).foregroundStyle(Theme.muted)
                    }
                    Divider().overlay(Theme.hairline)
                    detail("Placed", order.createdAt.formatted(date: .abbreviated, time: .shortened))
                    detail("Order ID", order.id, mono: true)
                }
                .foregroundStyle(Theme.ink)
                if let problem {
                    Label(problem, systemImage: "exclamationmark.triangle").font(.subheadline)
                        .foregroundStyle(Theme.warning)
                }
            }
            .padding(16)
        }
        .background(Theme.ground)
        .navigationTitle("Order")
        .navigationBarTitleDisplayMode(.inline)
        .toolbarBackground(Theme.shell, for: .navigationBar)
        .toolbarBackground(.visible, for: .navigationBar)
        .toolbarColorScheme(.dark, for: .navigationBar)
        .task { await pollWhilePending() }
    }

    private func detail(_ label: String, _ value: String, mono: Bool = false) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(label).font(.subheadline.weight(.semibold)).foregroundStyle(Theme.muted)
            Text(value)
                .font(mono ? .system(.footnote, design: .monospaced) : .body)
                .fixedSize(horizontal: false, vertical: true)   // wrap, never truncate an ID
                .textSelection(.enabled)
        }
        .accessibilityElement(children: .combine)
    }

    private func pollWhilePending() async {
        guard let client = model.client else { return }
        while !order.status.isTerminal, !Task.isCancelled {
            do {
                order = try await client.order(id: order.id)
                problem = nil
            } catch {
                problem = "Couldn't check this order just now; still trying."
            }
            if order.status.isTerminal { break }
            try? await Task.sleep(for: Self.pollInterval)
        }
    }
}

/// How far an order got, as three steps with a word each: created, sent to the
/// payment service (or waiting on it), then charged once or declined.
struct OrderProgressView: View {
    let status: OrderStatus

    private enum StepState { case done, current, upcoming, failed }

    var body: some View {
        let steps: [(String, StepState)] = [
            ("Created", .done),
            (status == .pending ? "Waiting on payment" : "Sent to payment", status == .pending ? .current : .done),
            status == .failed ? ("Declined", .failed) : ("Charged once", status == .paid ? .done : .upcoming),
        ]
        // Vertical: three labels side by side do not fit beside the ticket's
        // stub on a phone, and a progress list reads top to bottom anyway.
        VStack(alignment: .leading, spacing: 0) {
            ForEach(Array(steps.enumerated()), id: \.offset) { i, step in
                HStack(alignment: .top, spacing: 10) {
                    VStack(spacing: 0) {
                        dot(step.1)
                        if i < steps.count - 1 {
                            Rectangle().fill(step.1 == .done ? Theme.success : Theme.hairline)
                                .frame(width: 2, height: 14)
                        }
                    }
                    Text(step.0).font(.subheadline.weight(.semibold))
                        .foregroundStyle(step.1 == .upcoming ? Theme.muted : step.1 == .failed ? Theme.danger : Theme.ink)
                        .padding(.top, 3)
                }
                .accessibilityElement(children: .combine)
                .accessibilityValue(step.1 == .current ? "in progress" : step.1 == .upcoming ? "not yet" : "")
            }
        }
    }

    @ViewBuilder private func dot(_ state: StepState) -> some View {
        switch state {
        case .done:
            Image(systemName: "checkmark").font(.caption.weight(.bold)).foregroundStyle(Theme.paper)
                .frame(width: 26, height: 26).background(Theme.success, in: Circle())
        case .failed:
            Image(systemName: "xmark").font(.caption.weight(.bold)).foregroundStyle(Theme.paper)
                .frame(width: 26, height: 26).background(Theme.danger, in: Circle())
        case .current:
            ProgressView().controlSize(.mini).frame(width: 26, height: 26).background(Theme.warningBg, in: Circle())
        case .upcoming:
            Circle().strokeBorder(Theme.hairline, style: StrokeStyle(lineWidth: 2, dash: [3, 3])).frame(width: 26, height: 26)
        }
    }
}
