import { useCallback, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { AuthContext, TOKEN_STORAGE_KEY } from './context'
import type { Session } from './context'
import { decodeToken } from './jwt'

// sessionStorage, not localStorage: closing the tab signs you out, and the token never outlives it.

function sessionFromToken(token: string): Session | null {
  const decoded = decodeToken(token)
  if (!decoded.ok) return null
  return { token: token.trim(), userId: decoded.claims.sub, expiresAt: decoded.claims.exp * 1000 }
}

function loadStoredSession(): Session | null {
  try {
    const stored = sessionStorage.getItem(TOKEN_STORAGE_KEY)
    return stored ? sessionFromToken(stored) : null
  } catch {
    return null // storage can be unavailable (private mode, blocked site data)
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(loadStoredSession)
  const [notice, setNotice] = useState<string | null>(null)

  const signOut = useCallback((message?: string) => {
    try {
      sessionStorage.removeItem(TOKEN_STORAGE_KEY)
    } catch {
      // nothing stored to remove
    }
    setSession(null)
    setNotice(message ?? null)
  }, [])

  const signIn = useCallback((token: string) => {
    const decoded = decodeToken(token)
    if (!decoded.ok) return decoded.reason
    const next = sessionFromToken(token)
    if (!next) return 'That token is not valid.'
    try {
      sessionStorage.setItem(TOKEN_STORAGE_KEY, next.token)
    } catch {
      // still signed in for this page load
    }
    setNotice(null)
    setSession(next)
    return null
  }, [])

  // Sign out when the token expires, rather than waiting for the next request to fail.
  useEffect(() => {
    if (!session) return
    const timer = setTimeout(
      () => signOut('Your session expired. Sign in again to continue.'),
      Math.max(0, session.expiresAt - Date.now()),
    )
    return () => clearTimeout(timer)
  }, [session, signOut])

  const value = useMemo(
    () => ({ session, signIn, signOut, notice }),
    [session, signIn, signOut, notice],
  )
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
