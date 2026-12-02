import { useEffect, useId, useState } from 'react'
import type { TicketSummary } from '../mocks/handlers'
import { onCheckout, setPaymentOutage, ticketSummaries } from '../mocks/handlers'
import { Icon } from '../components/ui/Icon'
import { formatCents } from '../lib/money'
import { ticketNumber } from '../lib/ticket'
import { REPO_URL } from './config'

/** The most recent payment attempts shown in the banner. */
const SHOWN = 3

/**
 * The demo's banner: one calm line saying the back end is simulated (with a link to the real one)
 * and a switch that takes the payment service "down". Once you pay, each payment attempt gets a
 * chip counting its requests and its charges, so a retried payment visibly comes to one charge.
 */
export default function DemoBanner() {
  const [outage, setOutage] = useState(false)
  const [tickets, setTickets] = useState<TicketSummary[]>(ticketSummaries)
  const switchId = useId()

  useEffect(() => onCheckout(() => setTickets(ticketSummaries())), [])

  return (
    <aside aria-label="Demo" className="border-b border-border bg-sunken text-sm">
      <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-2">
        <p className="flex min-w-0 items-start gap-2 text-muted">
          <Icon name="info" className="mt-0.5 size-4 shrink-0 text-link" />
          <span>
            <strong className="text-fg">Demo mode:</strong> the back end is simulated in your
            browser. The real Go services are in the{' '}
            <a href={REPO_URL} className="font-semibold text-link underline hover:decoration-2">
              repository
            </a>
            .
          </span>
        </p>
        <label htmlFor={switchId} className="flex items-center gap-2.5 font-semibold sm:ml-auto">
          <input
            id={switchId}
            type="checkbox"
            role="switch"
            aria-checked={outage}
            className="switch"
            checked={outage}
            onChange={(e) => {
              setPaymentOutage(e.target.checked)
              setOutage(e.target.checked)
            }}
          />
          Simulate a payment outage
        </label>
      </div>
      {(outage || tickets.length > 0) && (
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-2 px-4 pb-2.5">
          {outage && (
            <span className="rounded-full bg-warning-bg px-3 py-1 font-semibold text-warning">
              Outage on: payments fail with 503 and retry with the same ticket
            </span>
          )}
          {tickets.length > 0 && (
            <ul aria-label="Your payment attempts" className="contents">
              {tickets.slice(0, SHOWN).map((t) => (
                <li
                  key={t.idempotencyKey}
                  className="inline-flex flex-wrap items-center gap-x-1.5 rounded-full border border-border bg-surface px-3 py-1"
                >
                  <span className="font-mono font-semibold text-ticket-ink">
                    {ticketNumber(t.idempotencyKey)}
                  </span>
                  <span className="text-muted">·</span>
                  <span className="font-display font-bold">{formatCents(t.amountCents)}</span>
                  <span className="text-muted">·</span>
                  <span>
                    {t.requests} {t.requests === 1 ? 'request' : 'requests'}
                  </span>
                  <span className="text-muted">·</span>
                  <Outcome t={t} />
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </aside>
  )
}

/** The attempt's result, from the counts: how many times money was actually taken. */
function Outcome({ t }: { t: TicketSummary }) {
  if (t.charges === 1) return <span className="font-semibold text-success">charged once</span>
  if (t.charges > 1)
    return <span className="font-semibold text-danger">charged {t.charges} times</span>
  if (t.outcome === 'declined')
    return <span className="font-semibold text-danger">declined, not charged</span>
  return <span className="font-semibold text-warning">not charged yet</span>
}
