import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { ApiError } from '../api/client'
import { useAuth } from './useAuth'

const isUnauthorized = (err: unknown) => err instanceof ApiError && err.status === 401

/**
 * TanStack Query, wired to auth: any 401 signs the user out (in one place, not in every page), and
 * the cache is wiped on sign-out, so the next person to sign in never sees the last one's data.
 */
export function QueryProvider({ children }: { children: ReactNode }) {
  const { session, signOut } = useAuth()
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 10_000,
            // Retrying a 4xx gives the same answer; retry only failures that may be temporary.
            retry: (failures, err) =>
              failures < 2 && !(err instanceof ApiError && err.status >= 400 && err.status < 500),
          },
        },
      }),
  )

  useEffect(() => {
    const expired = () => signOut('Your session is no longer valid. Sign in again to continue.')
    const unsubQueries = client.getQueryCache().subscribe((event) => {
      if (
        event.type === 'updated' &&
        event.action.type === 'error' &&
        isUnauthorized(event.action.error)
      ) {
        expired()
      }
    })
    const unsubMutations = client.getMutationCache().subscribe((event) => {
      if (
        event.type === 'updated' &&
        event.action.type === 'error' &&
        isUnauthorized(event.action.error)
      ) {
        expired()
      }
    })
    return () => {
      unsubQueries()
      unsubMutations()
    }
  }, [client, signOut])

  const signedIn = session !== null
  useEffect(() => {
    if (!signedIn) client.clear()
  }, [client, signedIn])

  return <QueryClientProvider client={client}>{children}</QueryClientProvider>
}
