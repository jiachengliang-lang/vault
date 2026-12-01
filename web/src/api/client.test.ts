import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import * as z from 'zod/mini'
import { server } from '../test/server'
import { api, ApiError } from './client'
import { checkout } from './vault'

const order = {
  order_id: '1b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed',
  status: 'PAID',
  amount_cents: 1999,
  created_at: '2026-12-01T19:05:15Z',
}

describe('api', () => {
  it('sends the token and parses the body with the schema', async () => {
    let auth: string | null = null
    server.use(
      http.get('/v1/thing', ({ request }) => {
        auth = request.headers.get('Authorization')
        return HttpResponse.json({ n: 1 })
      }),
    )
    const res = await api('/v1/thing', { token: 'tok', schema: z.object({ n: z.number() }) })
    expect(res.data).toEqual({ n: 1 })
    expect(auth).toBe('Bearer tok')
  })

  it('turns an error response into an ApiError with the request ID and Retry-After', async () => {
    server.use(
      http.post('/v1/thing', () =>
        HttpResponse.json(
          { error: 'temporarily unavailable' },
          { status: 503, headers: { 'X-Request-ID': 'req-1', 'Retry-After': '1' } },
        ),
      ),
    )
    const err = await api('/v1/thing', { token: 't', method: 'POST', body: {} }).catch((e) => e)
    expect(err).toBeInstanceOf(ApiError)
    expect(err).toMatchObject({
      status: 503,
      message: 'temporarily unavailable',
      requestId: 'req-1',
      retryAfterSec: 1,
    })
  })

  it('copes with an error body that is not JSON', async () => {
    server.use(http.get('/v1/thing', () => new HttpResponse('upstream exploded', { status: 502 })))
    const err = await api('/v1/thing', { token: 't' }).catch((e) => e)
    expect(err).toMatchObject({ status: 502, retryAfterSec: null })
  })

  it('reports a response of the wrong shape instead of passing it on', async () => {
    server.use(http.get('/v1/thing', () => HttpResponse.json({ n: 'one' })))
    const err = await api('/v1/thing', { token: 't', schema: z.object({ n: z.number() }) }).catch(
      (e) => e,
    )
    expect(err).toBeInstanceOf(ApiError)
    expect(err.message).toMatch(/doesn’t understand/)
  })

  it('treats an unreachable server as status 0', async () => {
    server.use(http.get('/v1/thing', () => HttpResponse.error()))
    const err = await api('/v1/thing', { token: 't' }).catch((e) => e)
    expect(err).toMatchObject({ status: 0 })
  })

  it('returns no data for a 204', async () => {
    server.use(http.delete('/v1/thing', () => new HttpResponse(null, { status: 204 })))
    const res = await api('/v1/thing', { token: 't', method: 'DELETE' })
    expect(res.status).toBe(204)
    expect(res.data).toBeUndefined()
  })
})

describe('checkout', () => {
  it('sends the idempotency key and reports a replay', async () => {
    let key: string | null = null
    server.use(
      http.post('/v1/checkout', ({ request }) => {
        key = request.headers.get('Idempotency-Key')
        return HttpResponse.json(order, { status: 200, headers: { 'Idempotent-Replayed': 'true' } })
      }),
    )
    const r = await checkout('t', 1999, 'key-1')
    expect(key).toBe('key-1')
    expect(r).toEqual({ order, status: 200, replayed: true })
  })

  it('returns a decline as a result, not an error', async () => {
    server.use(
      http.post('/v1/checkout', () =>
        HttpResponse.json({ ...order, status: 'FAILED' }, { status: 402 }),
      ),
    )
    const r = await checkout('t', 2_000_000, 'key-2')
    expect(r.status).toBe(402)
    expect(r.order.status).toBe('FAILED')
  })
})
