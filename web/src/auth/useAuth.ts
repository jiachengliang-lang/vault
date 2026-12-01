import { useContext } from 'react'
import { AuthContext } from './context'
import type { AuthContextValue, Session } from './context'

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>')
  return ctx
}

/** The signed-in session. Only for components under <RequireAuth>, where there always is one. */
export function useSession(): Session {
  const { session } = useAuth()
  if (!session) throw new Error('useSession needs a signed-in user; render it under <RequireAuth>')
  return session
}
