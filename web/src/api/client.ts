import type * as z from 'zod/mini'
import { ErrorBodySchema } from './schemas'

/**
 * A failed request. status is the HTTP status, or 0 when the server couldn't be reached at all, in
 * which case the request may or may not have arrived (exactly the case idempotency keys exist for).
 */
export class ApiError extends Error {
  readonly status: number
  /** The gateway's X-Request-ID, for finding this request in the logs and traces. */
  readonly requestId: string | null
  /** Seconds the server asked us to wait before retrying (429, 503, and a 409 for a charge in progress). */
  readonly retryAfterSec: number | null

  constructor(
    status: number,
    message: string,
    requestId: string | null = null,
    retryAfterSec: number | null = null,
  ) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.requestId = requestId
    this.retryAfterSec = retryAfterSec
  }
}

export interface ApiResponse<T> {
  data: T
  status: number
  headers: Headers
}

interface RequestOptions<S extends z.ZodMiniType> {
  token: string
  /** Parses the response body. Omit for responses without one (204). */
  schema?: S
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE'
  body?: unknown
  headers?: Record<string, string>
  signal?: AbortSignal
  /** Non-2xx statuses that carry a normal body to parse, e.g. a declined checkout's 402. */
  acceptStatuses?: readonly number[]
}

/** The one place the app calls fetch: adds auth, sends and parses JSON, and turns failures into ApiError. */
export async function api<S extends z.ZodMiniType>(
  path: string,
  { token, schema, method = 'GET', body, headers, signal, acceptStatuses = [] }: RequestOptions<S>,
): Promise<ApiResponse<z.infer<S>>> {
  let res: Response
  try {
    res = await fetch(path, {
      method,
      signal,
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${token}`,
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch (err) {
    if (signal?.aborted) throw err
    throw new ApiError(0, "Couldn't reach the server. Check your connection and try again.")
  }

  const requestId = res.headers.get('X-Request-ID')
  if (!res.ok && !acceptStatuses.includes(res.status)) {
    const parsed = ErrorBodySchema.safeParse(await res.json().catch(() => null))
    const retryAfter = Number(res.headers.get('Retry-After'))
    throw new ApiError(
      res.status,
      parsed.success ? parsed.data.error : res.statusText || `Request failed (${res.status})`,
      requestId,
      res.headers.has('Retry-After') && Number.isFinite(retryAfter) ? retryAfter : null,
    )
  }

  if (!schema || res.status === 204) {
    return { data: undefined as z.infer<S>, status: res.status, headers: res.headers }
  }
  const result = schema.safeParse(await res.json().catch(() => undefined))
  if (!result.success) {
    throw new ApiError(
      res.status,
      'The server sent a response this page doesn’t understand.',
      requestId,
    )
  }
  return { data: result.data, status: res.status, headers: res.headers }
}
