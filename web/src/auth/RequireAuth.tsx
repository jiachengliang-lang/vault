import type { ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { useAuth } from './useAuth'

/** Renders its children only when signed in; otherwise sends the user to sign in and back here after. */
export function RequireAuth({ children }: { children: ReactNode }) {
  const { session } = useAuth()
  const location = useLocation()
  if (!session) {
    return <Navigate to="/signin" replace state={{ from: location.pathname + location.search }} />
  }
  return children
}
