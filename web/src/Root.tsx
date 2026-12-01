import { useState } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import { AuthProvider } from './auth/AuthContext'
import { QueryProvider } from './auth/QueryProvider'
import { ErrorBoundary } from './components/ErrorBoundary'
import { StartKeyContext } from './components/navigation'

/** Wraps every route in the app's providers. Lives inside the router so providers can navigate. */
export function Root() {
  const [startKey] = useState(useLocation().key)
  return (
    <ErrorBoundary>
      <StartKeyContext value={startKey}>
        <AuthProvider>
          <QueryProvider>
            <Outlet />
          </QueryProvider>
        </AuthProvider>
      </StartKeyContext>
    </ErrorBoundary>
  )
}
