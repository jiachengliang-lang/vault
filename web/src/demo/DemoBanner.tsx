import { useEffect, useId, useState } from 'react'
import type { CheckoutCall } from '../mocks/handlers'
import { onCheckout, recentCheckouts, setPaymentOutage } from '../mocks/handlers'
import { formatCents } from '../lib/money'
import { ticketNumber } from '../lib/ticket'
import { REPO_URL } from './config'

const statusText: Record<number, string> = {
  200: '200 same order, replayed',
  201: '201 paid',
  402: '402 declined',
  422: '422 key reused',
  503: '503 payment down',
}

/**
 * The demo's banner: says plainly that the back end is simulated, links to the real one, and has a
 * switch that takes the payment service "down", with a log of the checkout requests that shows the
 * retries reusing one idempotency key.
 */
export default function DemoBanner() {
  const [outage, setOutage] = useState(false)
  const [calls, setCalls] = useState<CheckoutCall[]>(recentCheckouts)
  const switchId = useId()

  useEffect(() => onCheckout(setCalls), [])

  return (
    <aside aria-label="Demo" className="bg-ticket text-sm text-ticket-ink">
      <div className="mx-auto max-w-5xl space-y-2 px-4 py-3">
        <p>
          <strong>Demo mode:</strong> the back end is simulated in your browser. The real Go
          services are in the{' '}
          <a href={REPO_URL} className="font-semibold underline hover:decoration-2">
            repository
          </a>
          .
        </p>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <label htmlFor={switchId} className="flex items-center gap-2 font-semibold">
            <input
              id={switchId}
              type="checkbox"
              role="switch"
              aria-checked={outage}
              className="size-5 accent-(--vault-ticket-ink)"
              checked={outage}
              onChange={(e) => {
                setPaymentOutage(e.target.checked)
                setOutage(e.target.checked)
              }}
            />
            Simulate a payment outage
          </label>
          <span>
            {outage
              ? 'Checkouts now fail with 503. The page retries with the same ticket; turn this off and the order is charged once.'
              : 'Turn it on, then pay.'}
          </span>
        </div>
        {calls.length > 0 && (
          <details open className="pt-1">
            <summary className="cursor-pointer font-semibold">
              Checkout requests, newest first
            </summary>
            <ol className="mt-1 space-y-0.5 font-mono text-xs">
              {calls.map((c, i) => (
                // Each part stays on one line; narrow screens wrap between parts, not inside them.
                <li key={`${c.at}-${i}`} className="flex flex-wrap gap-x-[1ch]">
                  <span className="whitespace-nowrap">{new Date(c.at).toLocaleTimeString()} ·</span>{' '}
                  <span className="whitespace-nowrap">
                    ticket {ticketNumber(c.idempotencyKey)} ·
                  </span>{' '}
                  <span className="whitespace-nowrap">
                    {formatCents(c.amountCents)} → {statusText[c.status] ?? c.status}
                  </span>
                </li>
              ))}
            </ol>
          </details>
        )}
      </div>
    </aside>
  )
}
