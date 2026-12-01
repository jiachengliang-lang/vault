import * as z from 'zod/mini'

export interface TokenClaims {
  /** The user's ID. */
  sub: string
  /** Expiry, in seconds since the epoch. */
  exp: number
  role?: string
}

const ClaimsSchema = z.object({
  sub: z.uuid(),
  exp: z.number(),
  role: z.optional(z.string()),
})

export type DecodeResult = { ok: true; claims: TokenClaims } | { ok: false; reason: string }

/**
 * Reads a token's claims for display and for knowing when it expires. It does NOT verify the
 * signature: only the gateway can, and it checks every request. A forged token gets nowhere.
 */
export function decodeToken(raw: string, nowMs = Date.now()): DecodeResult {
  const parts = raw.trim().split('.')
  const payload = parts[1]
  if (parts.length !== 3 || !payload) {
    return {
      ok: false,
      reason: "That doesn't look like a token: it should have three parts separated by dots.",
    }
  }
  let json: unknown
  try {
    json = JSON.parse(base64UrlDecode(payload))
  } catch {
    return { ok: false, reason: "That token can't be read. Copy the whole token and try again." }
  }
  const parsed = ClaimsSchema.safeParse(json)
  if (!parsed.success) {
    return { ok: false, reason: 'That token is missing a user ID or an expiry time.' }
  }
  if (parsed.data.exp * 1000 <= nowMs) {
    return { ok: false, reason: 'That token has expired. Make a new one and try again.' }
  }
  return { ok: true, claims: parsed.data }
}

function base64UrlDecode(s: string): string {
  const b64 = s
    .replace(/-/g, '+')
    .replace(/_/g, '/')
    .padEnd(Math.ceil(s.length / 4) * 4, '=')
  const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))
  return new TextDecoder().decode(bytes)
}
