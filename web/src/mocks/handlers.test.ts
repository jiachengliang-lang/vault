import { describe, expect, it } from 'vitest'
import { makeToken } from '../test/tokens'
import type { CheckoutCall } from './handlers'
import {
  onCheckout,
  recentCheckouts,
  resetFakeGateway,
  restore,
  setPaymentOutage,
  snapshot,
  ticketSummaries,
} from './handlers'

// The fake gateway's demo features. Requests go through the MSW server from the test setup.
const token = makeToken()
const auth = { Authorization: `Bearer ${token}` }
const checkout = (key: string, cents = 2500) =>
  fetch('/v1/checkout', {
    method: 'POST',
    headers: { ...auth, 'Idempotency-Key': key, 'Content-Type': 'application/json' },
    body: JSON.stringify({ amount_cents: cents }),
  })
const orders = async () =>
  (
    (await (await fetch('/v1/orders', { headers: auth })).json()) as {
      orders: { status: string }[]
    }
  ).orders

describe('fake gateway: simulated payment outage', () => {
  it('answers 503 and leaves the order pending, then finishes that same order on retry', async () => {
    setPaymentOutage(true)
    const down = await checkout('key-1')
    expect(down.status).toBe(503)
    expect(down.headers.get('Retry-After')).toBe('1')
    expect(await orders()).toEqual([expect.objectContaining({ status: 'PENDING' })])
    expect((await checkout('key-1')).status).toBe(503) // still down

    setPaymentOutage(false)
    const retry = await checkout('key-1')
    expect(retry.status).toBe(200)
    expect(retry.headers.get('Idempotent-Replayed')).toBe('true')
    expect(await orders()).toEqual([expect.objectContaining({ status: 'PAID' })]) // one order
  })

  it('reports each checkout call with its key and status', async () => {
    let calls: CheckoutCall[] = []
    const stop = onCheckout((latest) => (calls = latest))
    await checkout('key-2')
    await checkout('key-2')
    stop()
    expect(calls).toEqual(recentCheckouts())
    expect([...calls].reverse().map((c) => [c.idempotencyKey, c.status, c.replayed])).toEqual([
      ['key-2', 201, false],
      ['key-2', 200, true],
    ])
  })

  it('restores a snapshot', async () => {
    await checkout('key-3')
    const saved = snapshot()
    resetFakeGateway()
    expect(await orders()).toEqual([])
    restore(saved)
    expect(await orders()).toHaveLength(1)
  })

  it('counts requests and charges per payment attempt', async () => {
    setPaymentOutage(true)
    await checkout('key-4')
    await checkout('key-4')
    expect(ticketSummaries()[0]).toMatchObject({ requests: 2, charges: 0, outcome: 'pending' })
    setPaymentOutage(false)
    await checkout('key-4')
    await checkout('key-4') // a late duplicate after success: replayed, never charged again
    expect(ticketSummaries()[0]).toMatchObject({ requests: 4, charges: 1, outcome: 'charged' })
    await checkout('key-5', 2_000_000)
    expect(ticketSummaries()[0]).toMatchObject({ requests: 1, charges: 0, outcome: 'declined' })
  })
})
