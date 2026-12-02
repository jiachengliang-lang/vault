/**
 * The number printed on a payment's ticket: the first 8 characters of its idempotency key, in two
 * groups ("8CC1-C7D5"). Every retry of one attempt reuses the key, so it keeps the same number.
 */
export function ticketNumber(key: string): string {
  const hex = key.replace(/-/g, '').slice(0, 8).toUpperCase()
  return `${hex.slice(0, 4)}-${hex.slice(4)}`
}
