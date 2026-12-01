// Unsigned test tokens. The app only reads claims (the gateway verifies signatures), so a fake
// signature is enough here.
function b64url(obj: unknown): string {
  return btoa(JSON.stringify(obj)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export const TEST_USER = '8f14e45f-ceea-467a-a8a3-4a3c0e2b1d7c'

export function makeToken(claims: Record<string, unknown> = {}): string {
  const payload = { sub: TEST_USER, exp: Math.floor(Date.now() / 1000) + 3600, ...claims }
  return `${b64url({ alg: 'HS256', typ: 'JWT' })}.${b64url(payload)}.signature`
}
