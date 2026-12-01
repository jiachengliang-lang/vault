import type { ReactNode } from 'react'
import { ApiError } from '../api/client'
import { Alert } from './ui/Alert'

/**
 * An error, with the gateway's request ID when there is one, so a failure seen here can be found
 * in the logs and traces.
 */
export function ErrorMessage({
  title,
  error,
  message,
  children,
}: {
  title: string
  error: unknown
  /** What to say instead of the error's own message, e.g. a friendlier version of the server's. */
  message?: string
  children?: ReactNode
}) {
  const text = message ?? (error instanceof Error ? error.message : 'Something went wrong.')
  const requestId = error instanceof ApiError ? error.requestId : null
  return (
    <Alert tone="error" title={title}>
      <p>{text}</p>
      {requestId && (
        <p className="mt-1 text-muted">
          Request ID: <code>{requestId}</code>
        </p>
      )}
      {children && <div className="mt-3">{children}</div>}
    </Alert>
  )
}
