import type { ReactNode } from 'react'

/**
 * A claim ticket: the body on the left, a perforated stub on the right (below, on a phone) with a
 * label and a number. Checkout prints one per payment attempt, numbered from its idempotency key,
 * so a retried payment visibly keeps its ticket.
 */
export function Ticket({
  children,
  stubLabel,
  stubValue,
  className = '',
}: {
  children: ReactNode
  stubLabel: string
  stubValue: string
  className?: string
}) {
  return (
    <div className={`ticket-shadow ${className}`}>
      <div className="ticket">
        <div className="min-w-0 space-y-3 p-5 sm:p-6">{children}</div>
        <div className="ticket-stub flex flex-col justify-center gap-1 px-5 sm:items-center sm:px-3 sm:text-center">
          <span className="text-xs font-semibold tracking-wide uppercase">{stubLabel}</span>
          <span className="font-mono text-lg leading-tight font-semibold break-all sm:text-[1.05rem]">
            {stubValue}
          </span>
        </div>
      </div>
    </div>
  )
}
