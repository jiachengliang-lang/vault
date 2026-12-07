import SwiftUI
import VaultKit

/// Order history: newest first, a page at a time, each order a small ticket.
struct OrdersView: View {
    @Environment(AppModel.self) private var model
    @State private var orders: [Order] = []
    @State private var nextCursor: String?
    @State private var state: LoadState = .loading
    @State private var loadingMore = false
    @State private var path: [Order] = []

    enum LoadState: Equatable { case loading, loaded, failed(String) }

    var body: some View {
        NavigationStack(path: $path) {
            ScrollView {
                VStack(spacing: 0) {
                    ShellHeader(title: "Orders", lead: "Everything you've paid for, newest first.")
                    content
                        .padding(.horizontal, 16)
                        .offset(y: -44)
                }
            }
            .shellBackground()
            .toolbar(.hidden, for: .navigationBar)
            .refreshable { await load() }
            .task { await load() }   // every time the tab appears: a payment may have just landed
            .navigationDestination(for: Order.self) { OrderDetailView(order: $0) }
        }
    }

    @ViewBuilder private var content: some View {
        switch state {
        case .loading where orders.isEmpty:
            HStack(spacing: 10) { ProgressView(); Text("Loading orders…") }
                .foregroundStyle(Theme.muted)
                .frame(maxWidth: .infinity, minHeight: 120)
                .background(Theme.paper, in: RoundedRectangle(cornerRadius: 16))
        case .failed(let message) where orders.isEmpty:
            ErrorCard(title: "Couldn't load your orders", message: message) { Task { await load() } }
        default:
            if orders.isEmpty {
                EmptyOrders()
            } else {
                LazyVStack(spacing: 10) {
                    ForEach(orders) { order in
                        NavigationLink(value: order) { OrderRow(order: order) }
                            .buttonStyle(.plain)
                            .onAppear { if order.id == orders.last?.id { Task { await loadMore() } } }
                    }
                    if loadingMore { ProgressView().padding() }
                    if case .failed(let message) = state {
                        ErrorCard(title: "Couldn't load more orders", message: message) { Task { await loadMore() } }
                    }
                }
            }
        }
    }

    private func load() async {
        guard let client = model.client else { return }
        if orders.isEmpty { state = .loading }
        do {
            let page = try await client.orders(limit: 20)
            orders = page.orders
            nextCursor = page.nextCursor
            state = .loaded
            #if DEBUG
            // Development only: VAULT_OPEN_ORDER=first opens the newest order,
            // so a script can screenshot the detail screen.
            if ProcessInfo.processInfo.environment["VAULT_OPEN_ORDER"] == "first", path.isEmpty,
               let first = orders.first { path = [first] }
            #endif
        } catch {
            state = .failed(Self.describe(error))
        }
    }

    private func loadMore() async {
        guard let client = model.client, let cursor = nextCursor, !loadingMore else { return }
        loadingMore = true
        defer { loadingMore = false }
        do {
            let page = try await client.orders(limit: 20, cursor: cursor)
            // Keyset pages never overlap, but a refresh racing a page could;
            // keep each order once.
            let seen = Set(orders.map(\.id))
            orders += page.orders.filter { !seen.contains($0.id) }
            nextCursor = page.nextCursor
            state = .loaded
        } catch {
            state = .failed(Self.describe(error))
        }
    }

    static func describe(_ error: any Error) -> String {
        switch error as? VaultError {
        case .unauthenticated?: "Your session has expired. Sign in again."
        case .transport?, .unavailable?, .rateLimited?: "Vault isn't responding right now. Pull down to try again."
        default: error.localizedDescription
        }
    }
}

/// One order as a small ticket: a calendar block, when and which, how much, and
/// its status as a word.
struct OrderRow: View {
    let order: Order

    var body: some View {
        HStack(spacing: 14) {
            VStack(spacing: 0) {
                Text(order.createdAt.formatted(.dateTime.month(.abbreviated)).uppercased())
                    .font(.caption2.weight(.bold)).tracking(0.5)
                Text(order.createdAt.formatted(.dateTime.day()))
                    .font(.title3.weight(.bold))
            }
            .foregroundStyle(Theme.ticketInk)
            .frame(width: 48, height: 52)
            .background(Theme.ticket, in: RoundedRectangle(cornerRadius: 12))
            .accessibilityHidden(true)

            VStack(alignment: .leading, spacing: 3) {
                Text(order.createdAt.formatted(date: .abbreviated, time: .shortened))
                    .font(.subheadline.weight(.semibold)).foregroundStyle(Theme.ink)
                Text("Order \(order.shortNumber)")
                    .font(.system(.caption, design: .monospaced)).foregroundStyle(Theme.muted)
            }
            Spacer(minLength: 8)
            VStack(alignment: .trailing, spacing: 6) {
                MoneyText(money: order.amount, size: 20).foregroundStyle(Theme.ink)
                StatusTag(status: order.status)
            }
        }
        .padding(12)
        .background(Theme.paper, in: RoundedRectangle(cornerRadius: 16))
        .overlay(RoundedRectangle(cornerRadius: 16).stroke(Theme.hairline))
        .contentShape(RoundedRectangle(cornerRadius: 16))
        .accessibilityElement(children: .combine)
        .accessibilityHint("Opens the order")
    }
}

struct EmptyOrders: View {
    var body: some View {
        VStack(spacing: 8) {
            Image(systemName: "ticket").font(.largeTitle).rotationEffect(.degrees(-12))
                .foregroundStyle(Theme.ticketInk)
            Text("No orders yet").font(.headline).foregroundStyle(Theme.ink)
            Text("Orders you pay for appear here.").foregroundStyle(Theme.muted)
        }
        .frame(maxWidth: .infinity)
        .padding(.vertical, 40)
        .background(Theme.paper, in: RoundedRectangle(cornerRadius: 16))
        .overlay(RoundedRectangle(cornerRadius: 16).strokeBorder(Theme.hairline, style: StrokeStyle(lineWidth: 2, dash: [7, 6])))
    }
}

struct ErrorCard: View {
    let title: String
    let message: String
    let retry: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            Label(title, systemImage: "xmark.circle").font(.headline).foregroundStyle(Theme.danger)
            Text(message).foregroundStyle(Theme.ink)
            Button("Try again", action: retry)
                .font(.subheadline.weight(.semibold)).foregroundStyle(Theme.ink)
                .padding(.horizontal, 16).padding(.vertical, 9)
                .background(Theme.paper, in: Capsule()).overlay(Capsule().stroke(Theme.hairline))
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(16)
        .background(Theme.dangerBg, in: RoundedRectangle(cornerRadius: 16))
        .overlay(RoundedRectangle(cornerRadius: 16).stroke(Theme.danger.opacity(0.3)))
    }
}

extension Order {
    /// The order's short number, as printed on its stub: the first 8 hex
    /// characters of its ID in two groups, as on the web client.
    var shortNumber: String {
        let hex = id.replacingOccurrences(of: "-", with: "").prefix(8).uppercased()
        return "\(hex.prefix(4))-\(hex.dropFirst(4))"
    }
}
