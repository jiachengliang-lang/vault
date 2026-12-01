import { api } from './client'
import { OrderPageSchema, OrderSchema, ProfileSchema } from './schemas'
import type { Order, OrderPage, Profile } from './schemas'

// One typed function per gateway endpoint. Pages call these, never fetch.

export interface CheckoutResult {
  order: Order
  /** 201 paid, 200 an earlier paid attempt replayed, 402 declined (now or earlier). */
  status: number
  /** True when the gateway returned an earlier attempt's result for this idempotency key. */
  replayed: boolean
}

export async function checkout(
  token: string,
  amountCents: number,
  idempotencyKey: string,
  signal?: AbortSignal,
): Promise<CheckoutResult> {
  const res = await api('/v1/checkout', {
    token,
    signal,
    method: 'POST',
    schema: OrderSchema,
    body: { amount_cents: amountCents },
    headers: { 'Idempotency-Key': idempotencyKey },
    acceptStatuses: [402], // a decline is an answer, not a failure: the body is the FAILED order
  })
  return {
    order: res.data,
    status: res.status,
    replayed: res.headers.get('Idempotent-Replayed') === 'true',
  }
}

export async function listOrders(
  token: string,
  opts: { limit?: number; cursor?: string; signal?: AbortSignal } = {},
): Promise<OrderPage> {
  const q = new URLSearchParams()
  if (opts.limit) q.set('limit', String(opts.limit))
  if (opts.cursor) q.set('cursor', opts.cursor)
  const query = q.size ? `?${q}` : ''
  return (await api(`/v1/orders${query}`, { token, schema: OrderPageSchema, signal: opts.signal }))
    .data
}

export async function getOrder(token: string, id: string, signal?: AbortSignal): Promise<Order> {
  return (await api(`/v1/orders/${encodeURIComponent(id)}`, { token, schema: OrderSchema, signal }))
    .data
}

export async function getProfile(token: string, signal?: AbortSignal): Promise<Profile> {
  return (await api('/v1/me/profile', { token, schema: ProfileSchema, signal })).data
}

export async function putProfile(
  token: string,
  profile: { email: string; address: string },
): Promise<Profile> {
  return (
    await api('/v1/me/profile', { token, method: 'PUT', schema: ProfileSchema, body: profile })
  ).data
}

/** Deletes the account. Idempotent: an account that's already gone is also a 204. */
export async function deleteMe(token: string): Promise<void> {
  await api('/v1/me', { token, method: 'DELETE' })
}
