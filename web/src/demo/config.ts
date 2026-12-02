/** True in the public demo build (VITE_DEMO=1), where the gateway is simulated in the browser. */
export const IS_DEMO = import.meta.env.VITE_DEMO === '1'

export const REPO_URL = 'https://github.com/jiachengliang-lang/vault'

function b64url(obj: unknown): string {
  return btoa(JSON.stringify(obj)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

/**
 * A token for a new demo user. It's unsigned: the app only reads a token's claims (the real gateway
 * is what verifies signatures), and the simulated gateway accepts any token.
 */
export function makeDemoToken(): string {
  const claims = { sub: crypto.randomUUID(), exp: Math.floor(Date.now() / 1000) + 7 * 24 * 3600 }
  return `${b64url({ alg: 'none', typ: 'JWT' })}.${b64url(claims)}.demo`
}
