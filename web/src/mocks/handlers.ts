import { http, HttpResponse } from 'msw'
import type { Order } from '../api/schemas'

// A stand-in for the gateway, shared by tests (and later the in-browser demo). It mimics the real
// API's status codes, headers and idempotency rules; keep it in step with internal/gateway.
// Tests override single routes with server.use(...).

/** The test payment provider declines anything above $10,000, like internal/payment's mock. */
export const DECLINE_ABOVE_CENTS = 1_000_000

const headers = (extra: Record<string, string> = {}) => ({
  'X-Request-ID': crypto.randomUUID(),
  ...extra,
})
const error = (status: number, message: string, extra: Record<string, string> = {}) =>
  HttpResponse.json({ error: message }, { status, headers: headers(extra) })

// Orders by "<token>|<idempotency key>": keys are scoped per user, as in the real order service.
const ordersByKey = new Map<string, Order>()

/** Forgets every order. Called between tests. */
export function resetFakeGateway() {
  ordersByKey.clear()
}

function bearer(request: Request): string | null {
  const auth = request.headers.get('Authorization')
  return auth?.startsWith('Bearer ') ? auth.slice(7) : null
}

export const handlers = [
  http.post('/v1/checkout', async ({ request }) => {
    const token = bearer(request)
    if (!token) return error(401, 'missing bearer token')
    const key = request.headers.get('Idempotency-Key')
    if (!key || key.length > 128)
      return error(400, 'Idempotency-Key header is required (1-128 chars)')
    const body = (await request.json().catch(() => null)) as { amount_cents?: unknown } | null
    const amount = body?.amount_cents
    if (typeof amount !== 'number' || !Number.isInteger(amount) || amount <= 0) {
      return error(400, 'body must be {"amount_cents": <positive integer>}')
    }

    const existing = ordersByKey.get(`${token}|${key}`)
    if (existing) {
      if (existing.amount_cents !== amount) {
        return error(422, 'idempotency key already used with a different amount')
      }
      return HttpResponse.json(existing, {
        status: existing.status === 'FAILED' ? 402 : 200,
        headers: headers({ 'Idempotent-Replayed': 'true' }),
      })
    }

    const order: Order = {
      order_id: crypto.randomUUID(),
      status: amount > DECLINE_ABOVE_CENTS ? 'FAILED' : 'PAID',
      amount_cents: amount,
      created_at: new Date().toISOString().replace(/\.\d+Z$/, 'Z'),
    }
    ordersByKey.set(`${token}|${key}`, order)
    return HttpResponse.json(order, {
      status: order.status === 'FAILED' ? 402 : 201,
      headers: headers(),
    })
  }),

  http.get('/v1/me/profile', ({ request }) => {
    if (!bearer(request)) return error(401, 'missing bearer token')
    return error(404, 'user not found')
  }),
]
