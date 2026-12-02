import { lazy, Suspense, useState } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import { AuthProvider } from './auth/AuthContext'
import { QueryProvider } from './auth/QueryProvider'
import { ErrorBoundary } from './components/ErrorBoundary'
import { StartKeyContext } from './components/navigation'
// Only the demo build has a banner. The env check is written out (not IS_DEMO) so the bundler can
// see it's false in a normal build and leave the banner's chunk out entirely.
const DemoBanner =
  import.meta.env.VITE_DEMO === '1' ? lazy(() => import('./demo/DemoBanner')) : null

/** Wraps every route in the app's providers. Lives inside the router so providers can navigate. */
export function Root() {
  const [startKey] = useState(useLocation().key)
  return (
    <ErrorBoundary>
      <StartKeyContext value={startKey}>
        <AuthProvider>
          <QueryProvider>
            {DemoBanner && (
              <Suspense fallback={null}>
                <DemoBanner />
              </Suspense>
            )}
            <Outlet />
          </QueryProvider>
        </AuthProvider>
      </StartKeyContext>
    </ErrorBoundary>
  )
}
