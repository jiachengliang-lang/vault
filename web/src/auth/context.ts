import { createContext } from 'react'

export interface Session {
  token: string
  userId: string
  /** Milliseconds since the epoch. */
  expiresAt: number
}

export interface AuthContextValue {
  session: Session | null
  /** Signs in with a pasted token. Returns an error message, or null on success. */
  signIn: (token: string) => string | null
  /** Signs out. notice, if given, is shown on the sign-in page (e.g. why it happened). */
  signOut: (notice?: string) => void
  /** A message for the sign-in page, left by the last sign-out. */
  notice: string | null
}

export const AuthContext = createContext<AuthContextValue | null>(null)

/** Where the session's token lives: sessionStorage, so closing the tab signs you out. */
export const TOKEN_STORAGE_KEY = 'vault.token'
