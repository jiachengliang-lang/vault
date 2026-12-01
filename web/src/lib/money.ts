export type ParseResult = { ok: true; cents: number } | { ok: false; reason: string }

// "$1,234.50", "1234.5", "12": optional $, digits with optional thousands commas, up to 2 decimals.
const AMOUNT = /^\$?\s*(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?$/

/**
 * Parses what a person typed into integer cents. String math only: parseFloat would turn some
 * amounts into binary fractions (0.1 + 0.2 !== 0.3), and money must be exact.
 */
export function parseAmount(input: string): ParseResult {
  const text = input.trim()
  if (text === '') return { ok: false, reason: 'Enter an amount.' }
  if (text.startsWith('-')) return { ok: false, reason: 'The amount must be more than zero.' }
  if (/\.\d{3,}$/.test(text)) return { ok: false, reason: 'Use at most two decimal places.' }
  const m = AMOUNT.exec(text)
  if (!m) return { ok: false, reason: 'Enter an amount like 12.34.' }

  const dollars = m[1]!.replace(/,/g, '')
  const fraction = (m[2] ?? '').padEnd(2, '0')
  const cents = Number(dollars) * 100 + Number(fraction)
  if (!Number.isSafeInteger(cents)) return { ok: false, reason: 'That amount is too large.' }
  if (cents === 0) return { ok: false, reason: 'The amount must be more than zero.' }
  return { ok: true, cents }
}

const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' })

/** 1234 -> "$12.34". */
export function formatCents(cents: number): string {
  return usd.format(cents / 100)
}
