import { describe, expect, it } from 'vitest'
import { makeToken, TEST_USER } from '../test/tokens'
import { decodeToken } from './jwt'

describe('decodeToken', () => {
  it('reads the user and expiry from a valid token', () => {
    const exp = Math.floor(Date.now() / 1000) + 60
    const r = decodeToken(`  ${makeToken({ exp, role: 'support' })}\n`)
    expect(r).toEqual({ ok: true, claims: { sub: TEST_USER, exp, role: 'support' } })
  })

  it.each([
    ['', 'three parts'],
    ['abc.def', 'three parts'],
    ['a.!!!.c', "can't be read"],
    [makeToken({ sub: 'not-a-uuid' }), 'missing a user ID'],
    [makeToken({ exp: undefined }), 'missing a user ID or an expiry'],
    [makeToken({ exp: Math.floor(Date.now() / 1000) - 1 }), 'expired'],
  ])('rejects %j', (token, reason) => {
    expect(decodeToken(token)).toEqual({ ok: false, reason: expect.stringContaining(reason) })
  })

  it('handles non-ASCII claims', () => {
    expect(decodeToken(makeToken({ role: 'café' })).ok).toBe(true)
  })
})
