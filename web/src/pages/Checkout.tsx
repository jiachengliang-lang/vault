import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { checkoutWithRetries, MAX_RETRIES } from '../api/checkoutWithRetries'
import { ApiError } from '../api/client'
import type { CheckoutResult } from '../api/vault'
import { useSession } from '../auth/useAuth'
import { ErrorMessage } from '../components/ErrorMessage'
import { StatusBadge } from '../components/StatusBadge'
import { Alert } from '../components/ui/Alert'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { TextField } from '../components/ui/TextField'
import { formatCents, parseAmount } from '../lib/money'
import { PageHeading } from '../components/PageHeading'
import { randomId } from '../lib/ids'

/**
 * One checkout attempt. Its idempotency key is made when the person presses Pay and is reused for
 * every retry of that attempt, automatic or "Try again", so however many requests reach the
 * server, the order is charged at most once. A new key is made only once the attempt is finished
 * (paid or declined) or the amount changes.
 */
interface Attempt {
  key: string
  cents: number
}

type Phase =
  | { kind: 'idle' }
  | { kind: 'working'; retry: number } // retry 0 is the first request
  | { kind: 'done'; result: CheckoutResult }
  // retry is the attempt to send again with "Try again", or null if it can't be retried as is
  | { kind: 'failed'; error: unknown; retry: Attempt | null }

function failureMessage(err: unknown): string {
  if (!(err instanceof ApiError)) return 'Something went wrong.'
  switch (err.status) {
    case 0:
      return err.message
    case 503:
      return 'The payment service isn’t responding right now.'
    case 429:
      return 'Too many payment requests right now.'
    case 409:
      return 'This payment is still being processed.'
    case 422:
      return 'This attempt’s key was already used for a different amount, so nothing was charged. Press Pay to start a new payment.'
    default:
      return err.message
  }
}

export function Checkout() {
  const { token } = useSession()
  const queryClient = useQueryClient()
  const [amount, setAmount] = useState('')
  const [fieldError, setFieldError] = useState<string | null>(null)
  const [phase, setPhase] = useState<Phase>({ kind: 'idle' })
  const attempt = useRef<Attempt | null>(null)
  const inFlight = useRef<AbortController | null>(null)

  useEffect(() => () => inFlight.current?.abort(), [])

  const pay = useMutation({
    mutationFn: ({ key, cents, signal }: Attempt & { signal: AbortSignal }) =>
      checkoutWithRetries(token, cents, key, {
        signal,
        onRetry: (n) => setPhase({ kind: 'working', retry: n }),
      }),
  })

  const run = async (a: Attempt) => {
    if (inFlight.current) return // a double click: the first request is already on its way
    const controller = new AbortController()
    inFlight.current = controller
    setPhase({ kind: 'working', retry: 0 })
    try {
      const result = await pay.mutateAsync({ ...a, signal: controller.signal })
      attempt.current = null // finished: the next payment gets a new key
      // Clear the amount, so a second click that lands after a fast success can't pay again.
      setAmount('')
      setPhase({ kind: 'done', result })
      void queryClient.invalidateQueries({ queryKey: ['orders'] })
    } catch (err) {
      if (controller.signal.aborted) return // left the page
      if (err instanceof ApiError && err.status === 422) {
        attempt.current = null // the key belongs to another amount; never reuse it
      }
      if (err instanceof ApiError && err.status === 400) {
        attempt.current = null
        setFieldError(err.message)
        setPhase({ kind: 'idle' })
        return
      }
      setPhase({ kind: 'failed', error: err, retry: attempt.current })
    } finally {
      if (inFlight.current === controller) inFlight.current = null
    }
  }

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (phase.kind === 'done' && amount.trim() === '') return // the stray second click of a double click
    const parsed = parseAmount(amount)
    if (!parsed.ok) {
      setFieldError(parsed.reason)
      return
    }
    if (!attempt.current || attempt.current.cents !== parsed.cents) {
      attempt.current = { key: randomId(), cents: parsed.cents }
    }
    void run(attempt.current)
  }

  const working = phase.kind === 'working'

  return (
    <div className="space-y-6">
      <PageHeading>Checkout</PageHeading>
      <div className="grid gap-6 lg:grid-cols-2 lg:items-start">
        <Card>
          <form onSubmit={submit} noValidate className="space-y-4">
            <TextField
              label="Amount (USD)"
              hint="The test payment provider declines anything over $10,000."
              inputMode="decimal"
              autoComplete="off"
              placeholder="25.00"
              value={amount}
              onChange={(e) => {
                setAmount(e.target.value)
                setFieldError(null)
                if (!working) setPhase({ kind: 'idle' })
              }}
              error={fieldError}
              required
            />
            <Button type="submit" loading={working} className="w-full">
              Pay
            </Button>
          </form>
        </Card>

        <div aria-live="polite">
          {working && (
            <Alert tone="info">
              {phase.retry === 0
                ? 'Processing payment…'
                : `Retrying (${phase.retry} of ${MAX_RETRIES})…`}
            </Alert>
          )}
          {phase.kind === 'done' && <Result result={phase.result} />}
          {phase.kind === 'failed' && (
            <ErrorMessage
              title="Payment didn’t go through"
              error={phase.error}
              message={
                failureMessage(phase.error) +
                (phase.retry ? ' It’s safe to try again: you won’t be charged twice.' : '')
              }
            >
              {phase.retry && (
                <Button variant="secondary" onClick={() => phase.retry && void run(phase.retry)}>
                  Try again
                </Button>
              )}
            </ErrorMessage>
          )}
        </div>
      </div>
    </div>
  )
}

function Result({ result }: { result: CheckoutResult }) {
  const { order, replayed } = result
  const paid = order.status === 'PAID'
  return (
    <Card className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">{paid ? 'Payment complete' : 'Payment declined'}</h2>
        <StatusBadge status={order.status} />
      </div>
      <p className="text-3xl font-semibold tabular-nums">{formatCents(order.amount_cents)}</p>
      {!paid && <p className="text-muted">The card was declined, so nothing was charged.</p>}
      {replayed && (
        // The gateway marks a reply Idempotent-Replayed both when the earlier attempt had already
        // finished and when this request finished it, so say what's true in both cases.
        <p className="text-muted">
          {paid
            ? 'This is the same payment as your earlier attempt, so you were charged only once.'
            : 'This is the same payment as your earlier attempt.'}
        </p>
      )}
      <p className="text-sm">
        Order{' '}
        <Link
          to={`/orders/${order.order_id}`}
          className="font-mono text-accent underline underline-offset-4"
        >
          {order.order_id}
        </Link>
      </p>
    </Card>
  )
}
