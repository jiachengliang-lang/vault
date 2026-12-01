import { describe, expect, it } from 'vitest'
import { formatCents, parseAmount } from './money'

describe('parseAmount', () => {
  it.each([
    ['12', 1200],
    ['12.3', 1230],
    ['12.34', 1234],
    ['0.01', 1],
    ['0.1', 10],
    ['$1,234.50', 123450],
    ['$ 5', 500],
    ['  7.05  ', 705],
    ['1,000,000', 100000000],
    ['1234567', 123456700],
    ['10000.01', 1000001], // the first amount the test payment provider declines
  ])('%j is %i cents', (input, cents) => {
    expect(parseAmount(input)).toEqual({ ok: true, cents })
  })

  it.each([
    ['', 'Enter an amount'],
    ['   ', 'Enter an amount'],
    ['0', 'more than zero'],
    ['0.00', 'more than zero'],
    ['-5', 'more than zero'],
    ['12.345', 'two decimal places'],
    ['abc', 'like 12.34'],
    ['12.', 'like 12.34'],
    ['.5', 'like 12.34'],
    ['1,23', 'like 12.34'],
    ['12,34.00', 'like 12.34'],
    ['1e3', 'like 12.34'],
    ['12 34', 'like 12.34'],
    ['99999999999999999999', 'too large'],
  ])('rejects %j', (input, reason) => {
    expect(parseAmount(input)).toEqual({ ok: false, reason: expect.stringContaining(reason) })
  })
})

describe('formatCents', () => {
  it.each([
    [1234, '$12.34'],
    [5, '$0.05'],
    [123450, '$1,234.50'],
  ])('%i is %s', (cents, text) => {
    expect(formatCents(cents)).toBe(text)
  })
})
