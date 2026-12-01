import { Outlet } from 'react-router-dom'
import { AuthProvider } from './auth/AuthContext'
import { QueryProvider } from './auth/QueryProvider'
import { ErrorBoundary } from './components/ErrorBoundary'

/** Wraps every route in the app's providers. Lives inside the router so providers can navigate. */
export function Root() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <QueryProvider>
          <Outlet />
        </QueryProvider>
      </AuthProvider>
    </ErrorBoundary>
  )
}
