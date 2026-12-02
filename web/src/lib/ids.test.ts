import { describe, expect, it } from 'vitest'
import { randomId } from './ids'

const V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

describe('randomId', () => {
  it('uses crypto.randomUUID when the page is a secure context', () => {
    expect(randomId()).toMatch(V4)
  })

  it('still works over plain HTTP, where crypto.randomUUID is missing', () => {
    Object.defineProperty(crypto, 'randomUUID', { value: undefined, configurable: true })
    try {
      const ids = new Set(Array.from({ length: 1000 }, randomId))
      expect(ids.size).toBe(1000)
      for (const id of ids) expect(id).toMatch(V4)
    } finally {
      delete (crypto as { randomUUID?: unknown }).randomUUID
    }
  })
})
