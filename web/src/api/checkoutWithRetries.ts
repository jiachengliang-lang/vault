import { ApiError } from './client'
import { checkout } from './vault'
import type { CheckoutResult } from './vault'

export const MAX_RETRIES = 3

/**
 * Failures worth retrying automatically. All are safe to retry because every attempt reuses the
 * same idempotency key, so the gateway returns the original order instead of charging again:
 * - 0: the server couldn't be reached; the request may or may not have arrived.
 * - 503: a downstream service failed. 429: rate limited.
 * - 409 with Retry-After: a charge for this order is already in progress. (Other 409s aren't retryable.)
 */
export function isRetryable(err: unknown): err is ApiError {
  if (!(err instanceof ApiError)) return false
  return (
    err.status === 0 ||
    err.status === 503 ||
    err.status === 429 ||
    (err.status === 409 && err.retryAfterSec !== null)
  )
}

/** Wait before retry n (1-based): the server's Retry-After (default 1 s), doubling each time. */
export function retryDelayMs(err: ApiError, n: number): number {
  return (err.retryAfterSec ?? 1) * 1000 * 2 ** (n - 1)
}

interface Options {
  /** Called before each automatic retry, with its number (1..MAX_RETRIES). */
  onRetry?: (n: number) => void
  signal?: AbortSignal
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>
}

/**
 * One checkout attempt: the first request plus up to MAX_RETRIES automatic retries, every one with
 * the same idempotency key. Throws the last error if they all fail.
 */
export async function checkoutWithRetries(
  token: string,
  amountCents: number,
  idempotencyKey: string,
  { onRetry, signal, sleep = abortableSleep }: Options = {},
): Promise<CheckoutResult> {
  for (let n = 0; ; n++) {
    try {
      return await checkout(token, amountCents, idempotencyKey, signal)
    } catch (err) {
      if (!isRetryable(err) || n === MAX_RETRIES) throw err
      onRetry?.(n + 1)
      await sleep(retryDelayMs(err, n + 1), signal)
    }
  }
}

function abortableSleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason)
    const timer = setTimeout(resolve, ms)
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(timer)
        reject(signal.reason)
      },
      { once: true },
    )
  })
}
