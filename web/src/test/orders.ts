import type { Order } from '../api/schemas'

/** n orders, newest first, one minute apart. */
export function makeOrders(n: number, status: Order['status'] = 'PAID'): Order[] {
  const start = Date.parse('2026-11-01T12:00:00Z')
  return Array.from({ length: n }, (_, i) => ({
    order_id: crypto.randomUUID(),
    status,
    amount_cents: 100 * (i + 1),
    created_at: new Date(start - i * 60_000).toISOString().replace(/\.\d+Z$/, 'Z'),
  }))
}
