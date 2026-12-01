import { http, HttpResponse } from 'msw'
import { describe, expect, it, vi } from 'vitest'
import { server } from '../test/server'
import { ApiError } from './client'
import { checkoutWithRetries, isRetryable, retryDelayMs } from './checkoutWithRetries'

const order = {
  order_id: '1b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed',
  status: 'PAID',
  amount_cents: 500,
  created_at: '2026-12-01T19:05:15Z',
}

/** Answers the first `failures` checkouts with `fail`, then succeeds. Records each request's key. */
function flakyCheckout(failures: number, fail: () => Response) {
  const keys: (string | null)[] = []
  server.use(
    http.post('/v1/checkout', ({ request }) => {
      keys.push(request.headers.get('Idempotency-Key'))
      return keys.length <= failures ? fail() : HttpResponse.json(order, { status: 201 })
    }),
  )
  return keys
}

const unavailable = () =>
  HttpResponse.json(
    { error: 'temporarily unavailable' },
    { status: 503, headers: { 'Retry-After': '1' } },
  )

describe('checkoutWithRetries', () => {
  it('retries with the same key until it succeeds, waiting longer each time', async () => {
    const keys = flakyCheckout(2, unavailable)
    const sleep = vi.fn<(ms: number) => Promise<void>>(async () => {})
    const onRetry = vi.fn<(n: number) => void>()

    const result = await checkoutWithRetries('t', 500, 'key-1', { sleep, onRetry })

    expect(result.order.status).toBe('PAID')
    expect(keys).toEqual(['key-1', 'key-1', 'key-1'])
    expect(onRetry.mock.calls).toEqual([[1], [2]])
    expect(sleep.mock.calls.map((c) => c[0])).toEqual([1000, 2000])
  })

  it('gives up after three retries and throws the last error', async () => {
    const keys = flakyCheckout(99, unavailable)
    const err = await checkoutWithRetries('t', 500, 'k', { sleep: async () => {} }).catch((e) => e)
    expect(err).toMatchObject({ status: 503 })
    expect(keys).toHaveLength(4)
  })

  it('retries when the network fails', async () => {
    const keys = flakyCheckout(1, () => HttpResponse.error())
    const result = await checkoutWithRetries('t', 500, 'k', { sleep: async () => {} })
    expect(result.status).toBe(201)
    expect(keys).toHaveLength(2)
  })

  it('does not retry a decline or a reused key', async () => {
    flakyCheckout(99, () => HttpResponse.json({ error: 'key reused' }, { status: 422 }))
    const err = await checkoutWithRetries('t', 500, 'k', { sleep: async () => {} }).catch((e) => e)
    expect(err).toMatchObject({ status: 422 })
  })
})

describe('isRetryable', () => {
  it.each([
    [new ApiError(0, ''), true],
    [new ApiError(503, '', null, 1), true],
    [new ApiError(429, '', null, 1), true],
    [new ApiError(409, 'charge in progress', null, 1), true],
    [new ApiError(409, 'invalid status transition'), false], // no Retry-After: not a charge in progress
    [new ApiError(400, ''), false],
    [new ApiError(401, ''), false],
    [new ApiError(422, ''), false],
    [new Error('boom'), false],
  ])('%o -> %s', (err, want) => {
    expect(isRetryable(err)).toBe(want)
  })

  it('defaults to 1 s when there is no Retry-After', () => {
    expect(retryDelayMs(new ApiError(0, ''), 3)).toBe(4000)
  })
})
