import { http, HttpResponse } from 'msw'
import type { Order, Profile } from '../api/schemas'

// A stand-in for the gateway, shared by the tests and the in-browser demo (src/demo). It mimics the
// real API's status codes, headers and idempotency rules; keep it in step with internal/gateway.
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
// A token stands in for a user here; the real gateway uses the token's subject.
const ordersByKey = new Map<string, Order>()
// Each order's owner (token), so one user can't read another's.
const ownerOf = new Map<string, string>()
const profiles = new Map<string, Profile>()

// The demo's "simulate outage" switch: while it's on, the payment step fails as it would with the
// payment service down. The order is created (PENDING) and checkout answers 503; a retry with the
// same key once the outage is over finishes that same order.
let paymentOutage = false
export function setPaymentOutage(on: boolean) {
  paymentOutage = on
}

/** One checkout call, as the fake gateway saw it. The demo shows these. */
export interface CheckoutCall {
  at: number
  idempotencyKey: string
  amountCents: number
  status: number
  replayed: boolean
}
// The latest checkout calls, newest first. Kept here rather than by whoever displays them, so calls
// made before the demo banner has loaded still show up.
let recent: CheckoutCall[] = []

/**
 * What happened to one payment attempt (one idempotency key), counted as it happens: how many
 * requests arrived for it and how many times money was actually taken. The demo shows these, so
 * "charged once" on screen is a count, not a claim.
 */
export interface TicketSummary {
  idempotencyKey: string
  amountCents: number
  requests: number
  charges: number
  outcome: 'charged' | 'declined' | 'pending'
  /** Order of the latest request, so newest-first holds even within one millisecond. */
  lastSeq: number
}
const tickets = new Map<string, TicketSummary>()
let seq = 0
/** Every payment attempt seen so far, newest first. */
export const ticketSummaries = () => [...tickets.values()].sort((a, b) => b.lastSeq - a.lastSeq)
const listeners = new Set<(calls: CheckoutCall[]) => void>()
const RECENT_MAX = 6
/** The latest checkout calls, newest first. */
export const recentCheckouts = () => recent
/** Calls fn with the latest checkout calls after every checkout request. */
export function onCheckout(fn: (calls: CheckoutCall[]) => void): () => void {
  listeners.add(fn)
  return () => listeners.delete(fn)
}
const changeListeners = new Set<() => void>()
export function onStateChange(fn: () => void): () => void {
  changeListeners.add(fn)
  return () => changeListeners.delete(fn)
}
const changed = () => changeListeners.forEach((fn) => fn())

/** Everything the fake stores, as JSON, so the demo can keep it across a reload. */
export function snapshot(): string {
  return JSON.stringify({
    orders: [...ordersByKey],
    owners: [...ownerOf],
    profiles: [...profiles],
  })
}
export function restore(json: string) {
  const s = JSON.parse(json) as {
    orders: [string, Order][]
    owners: [string, string][]
    profiles: [string, Profile][]
  }
  resetFakeGateway()
  for (const [k, v] of s.orders) ordersByKey.set(k, v)
  for (const [k, v] of s.owners) ownerOf.set(k, v)
  for (const [k, v] of s.profiles) profiles.set(k, v)
}

/** Forgets everything. Called between tests. */
export function resetFakeGateway() {
  ordersByKey.clear()
  ownerOf.clear()
  profiles.clear()
  paymentOutage = false
  recent = []
  tickets.clear()
}

/** Adds an order directly, e.g. to set up a history page in a test. */
export function seedOrder(token: string, order: Order) {
  ordersByKey.set(`${token}|seed-${order.order_id}`, order)
  ownerOf.set(order.order_id, token)
}

const newestFirst = (a: Order, b: Order) =>
  b.created_at.localeCompare(a.created_at) || b.order_id.localeCompare(a.order_id)

function userIdOf(token: string): string {
  try {
    const payload = JSON.parse(
      atob(token.split('.')[1]!.replace(/-/g, '+').replace(/_/g, '/')),
    ) as {
      sub?: string
    }
    return payload.sub ?? crypto.randomUUID()
  } catch {
    return crypto.randomUUID()
  }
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

    const ticket = tickets.get(key) ?? {
      idempotencyKey: key,
      amountCents: amount,
      requests: 0,
      charges: 0,
      outcome: 'pending' as const,
      lastSeq: 0,
    }
    tickets.set(key, ticket)
    const log = (status: number, replayed: boolean) => {
      const call = { at: Date.now(), idempotencyKey: key, amountCents: amount, status, replayed }
      ticket.requests++
      ticket.lastSeq = ++seq
      recent = [call, ...recent].slice(0, RECENT_MAX)
      listeners.forEach((fn) => fn(recent))
    }
    const charge = (o: Order) => {
      o.status = amount > DECLINE_ABOVE_CENTS ? 'FAILED' : 'PAID'
      if (o.status === 'PAID') ticket.charges++
      ticket.outcome = o.status === 'PAID' ? 'charged' : 'declined'
    }
    const outage = () => {
      log(503, false)
      return error(503, 'payment service unavailable, retry with the same Idempotency-Key', {
        'Retry-After': '1',
      })
    }

    const existing = ordersByKey.get(`${token}|${key}`)
    if (existing) {
      if (existing.amount_cents !== amount) {
        log(422, false)
        return error(422, 'idempotency key already used with a different amount')
      }
      if (existing.status === 'PENDING') {
        // Left unfinished by an outage: finish charging the same order.
        if (paymentOutage) return outage()
        charge(existing)
        changed()
      }
      const status = existing.status === 'FAILED' ? 402 : 200
      log(status, true)
      return HttpResponse.json(existing, {
        status,
        headers: headers({ 'Idempotent-Replayed': 'true' }),
      })
    }

    const order: Order = {
      order_id: crypto.randomUUID(),
      status: 'PENDING',
      amount_cents: amount,
      created_at: new Date().toISOString().replace(/\.\d+Z$/, 'Z'),
    }
    ordersByKey.set(`${token}|${key}`, order)
    ownerOf.set(order.order_id, token)
    if (paymentOutage) {
      changed()
      return outage()
    }
    charge(order)
    changed()
    const status = order.status === 'FAILED' ? 402 : 201
    log(status, false)
    return HttpResponse.json(order, { status, headers: headers() })
  }),

  // Newest first; the cursor is the last order ID of the previous page (the real one is opaque too).
  http.get('/v1/orders', ({ request }) => {
    const token = bearer(request)
    if (!token) return error(401, 'missing bearer token')
    const url = new URL(request.url)
    const limit = Math.min(Math.max(Number(url.searchParams.get('limit')) || 20, 1), 50)
    const cursor = url.searchParams.get('cursor')
    const mine = [...ordersByKey.values()]
      .filter((o) => ownerOf.get(o.order_id) === token)
      .sort(newestFirst)
    let start = 0
    if (cursor) {
      start = mine.findIndex((o) => o.order_id === cursor) + 1
      if (start === 0) return error(400, 'invalid cursor')
    }
    const page = mine.slice(start, start + limit)
    const more = start + limit < mine.length
    return HttpResponse.json(
      { orders: page, ...(more ? { next_cursor: page.at(-1)!.order_id } : {}) },
      { headers: headers() },
    )
  }),

  http.get('/v1/orders/:id', ({ request, params }) => {
    const token = bearer(request)
    if (!token) return error(401, 'missing bearer token')
    const order = [...ordersByKey.values()].find((o) => o.order_id === params.id)
    // 404, not 403, for someone else's order, so IDs can't be probed.
    if (!order || ownerOf.get(order.order_id) !== token) return error(404, 'order not found')
    return HttpResponse.json(order, { headers: headers() })
  }),

  http.get('/v1/me/profile', ({ request }) => {
    const token = bearer(request)
    if (!token) return error(401, 'missing bearer token')
    const profile = profiles.get(token)
    return profile
      ? HttpResponse.json(profile, { headers: headers() })
      : error(404, 'user not found')
  }),

  http.put('/v1/me/profile', async ({ request }) => {
    const token = bearer(request)
    if (!token) return error(401, 'missing bearer token')
    const body = (await request.json().catch(() => null)) as {
      email?: unknown
      address?: unknown
    } | null
    if (typeof body?.email !== 'string' || body.email === '') {
      return error(400, 'body must be {"email": "...", "address": "..."}')
    }
    const profile: Profile = {
      user_id: userIdOf(token),
      email: body.email,
      address: typeof body.address === 'string' ? body.address : '',
    }
    profiles.set(token, profile)
    changed()
    return HttpResponse.json(profile, { headers: headers() })
  }),

  // Idempotent: deleting an account that's already gone is also a 204.
  http.delete('/v1/me', ({ request }) => {
    const token = bearer(request)
    if (!token) return error(401, 'missing bearer token')
    profiles.delete(token)
    changed()
    return new HttpResponse(null, { status: 204, headers: headers() })
  }),
]
