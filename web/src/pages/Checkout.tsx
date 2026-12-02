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
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { TextField } from '../components/ui/TextField'
import { formatCents, parseAmount } from '../lib/money'
import { PageHeader } from '../components/PageHeader'
import { Money } from '../components/Money'
import { randomId } from '../lib/ids'
import { ticketNumber } from '../lib/ticket'
import { Ticket } from '../components/Ticket'
import { Icon } from '../components/ui/Icon'
import { Spinner } from '../components/ui/Spinner'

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
  | { kind: 'working'; retry: number; key: string } // retry 0 is the first request
  | { kind: 'done'; result: CheckoutResult; key: string }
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
        onRetry: (n) => setPhase({ kind: 'working', retry: n, key }),
      }),
  })

  const run = async (a: Attempt) => {
    if (inFlight.current) return // a double click: the first request is already on its way
    const controller = new AbortController()
    inFlight.current = controller
    setPhase({ kind: 'working', retry: 0, key: a.key })
    try {
      const result = await pay.mutateAsync({ ...a, signal: controller.signal })
      attempt.current = null // finished: the next payment gets a new key
      // Clear the amount, so a second click that lands after a fast success can't pay again.
      setAmount('')
      setPhase({ kind: 'done', result, key: a.key })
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
  // The summary shows what Pay will charge, as soon as the field holds a valid amount.
  const preview = parseAmount(amount)

  const pick = (cents: number) => {
    setAmount((cents / 100).toFixed(2))
    setFieldError(null)
    if (!working) setPhase({ kind: 'idle' })
  }

  return (
    <div>
      <PageHeader
        title="Checkout"
        lead="Every payment gets a numbered ticket. If something fails on the way, retrying keeps the same ticket, so you can’t be charged twice."
      />
      <div className="relative -mt-14 grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:items-start">
        <Card>
          <form onSubmit={submit} noValidate className="space-y-5">
            <TextField
              label="Amount (USD)"
              hint="The test payment provider declines anything over $10,000."
              emphasis="hero"
              prefix="$"
              inputMode="decimal"
              autoComplete="off"
              placeholder="0.00"
              value={amount}
              onChange={(e) => {
                setAmount(e.target.value)
                setFieldError(null)
                if (!working) setPhase({ kind: 'idle' })
              }}
              error={fieldError}
              required
            />
            <fieldset className="flex flex-wrap gap-2">
              <legend className="sr-only">Quick amounts</legend>
              {QUICK_AMOUNTS.map((q) => (
                <button
                  key={q.cents}
                  type="button"
                  onClick={() => pick(q.cents)}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-border bg-sunken px-3.5 text-sm font-semibold transition-colors duration-150 hover:border-muted hover:bg-surface"
                >
                  <span className="font-display">{formatCents(q.cents).replace(/\.00$/, '')}</span>
                  {q.note && <span className="font-normal text-muted">{q.note}</span>}
                </button>
              ))}
            </fieldset>
            <dl className="space-y-2 rounded-xl bg-sunken px-4 py-3">
              <div className="flex items-baseline justify-between gap-4 text-sm text-muted">
                <dt>Test payment</dt>
                <dd className="font-display">{preview.ok ? formatCents(preview.cents) : '—'}</dd>
              </div>
              <div className="flex items-baseline justify-between gap-4 border-t border-border pt-2">
                <dt className="font-semibold">Total</dt>
                <dd className="text-2xl font-bold">
                  {preview.ok ? <Money cents={preview.cents} /> : '—'}
                </dd>
              </div>
            </dl>
            <Button type="submit" loading={working} className="w-full text-lg">
              Pay
            </Button>
          </form>
        </Card>

        <div className="lg:pt-6">
          {phase.kind === 'idle' && <GhostTicket />}
          <div aria-live="polite" className="space-y-4">
            {working && (
              <Ticket stubLabel="Ticket" stubValue={ticketNumber(phase.key)}>
                <p className="flex items-center gap-2.5 text-lg font-semibold">
                  <Spinner label={null} />
                  <span>
                    {phase.retry === 0
                      ? 'Processing payment…'
                      : `Retrying (${phase.retry} of ${MAX_RETRIES})…`}
                  </span>
                </p>
                <p className="text-muted">
                  {phase.retry === 0
                    ? 'Talking to the payment service.'
                    : 'The payment service didn’t answer. Same ticket as before, so this can’t charge you twice.'}
                </p>
              </Ticket>
            )}
            {phase.kind === 'done' && <Result result={phase.result} ticket={phase.key} />}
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
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                    <Button
                      variant="secondary"
                      onClick={() => phase.retry && void run(phase.retry)}
                    >
                      Try again
                    </Button>
                    <span className="text-sm text-muted">
                      Keeps ticket{' '}
                      <span className="font-mono font-semibold text-fg">
                        {ticketNumber(phase.retry.key)}
                      </span>
                    </span>
                  </div>
                )}
              </ErrorMessage>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

/** One-tap amounts, so trying the demo (and a decline) takes one click. */
const QUICK_AMOUNTS: { cents: number; note?: string }[] = [
  { cents: 500 },
  { cents: 2500 },
  { cents: 10000 },
  { cents: 2_000_000, note: 'declines' },
]

/** Before the first payment: the ticket's outline, blank, saying what will print there. */
function GhostTicket() {
  return (
    <Ticket stubLabel="Ticket" stubValue="····-····">
      <p className="flex items-center gap-2.5 text-lg font-semibold">
        <Icon name="ticket" className="size-6 -rotate-12 text-ticket-ink" />
        Your ticket prints here
      </p>
      <p className="text-muted">Pay any amount and you’ll get a numbered ticket for it.</p>
    </Ticket>
  )
}

function Result({ result, ticket }: { result: CheckoutResult; ticket: string }) {
  const { order, replayed } = result
  const paid = order.status === 'PAID'
  return (
    <Ticket stubLabel="Ticket" stubValue={ticketNumber(ticket)}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-bold">{paid ? 'Payment complete' : 'Payment declined'}</h2>
        <StatusBadge status={order.status} />
      </div>
      <p className="text-5xl font-bold tracking-tight">
        <Money cents={order.amount_cents} />
      </p>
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
      <p className="text-sm text-muted">
        Order{' '}
        <Link
          to={`/orders/${order.order_id}`}
          className="font-mono break-all text-link underline hover:decoration-2"
        >
          {order.order_id}
        </Link>
      </p>
    </Ticket>
  )
}
