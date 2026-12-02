import type { OrderStatus } from '../api/schemas'
import { Icon } from './ui/Icon'
import { Spinner } from './ui/Spinner'

type StepState = 'done' | 'current' | 'upcoming' | 'failed'

/**
 * An order's progress, Wise-style: created, sent to the payment service, then charged once or
 * declined. A pending order shows the middle step in progress, which is why its page keeps
 * checking. Every step has a word, so the state never rests on colour or icon alone.
 */
export function OrderProgress({ status }: { status: OrderStatus }) {
  const steps: { label: string; state: StepState }[] = [
    { label: 'Created', state: 'done' },
    {
      label: status === 'PENDING' ? 'Waiting on payment' : 'Sent to payment',
      state: status === 'PENDING' ? 'current' : 'done',
    },
    status === 'FAILED'
      ? { label: 'Declined', state: 'failed' }
      : { label: 'Charged once', state: status === 'PAID' ? 'done' : 'upcoming' },
  ]
  return (
    <ol aria-label="Progress" className="grid gap-3 sm:grid-cols-3 sm:gap-2">
      {steps.map((s, i) => (
        <li
          key={s.label}
          aria-current={s.state === 'current' ? 'step' : undefined}
          className="flex items-center gap-2.5 sm:flex-col sm:items-start"
        >
          <span className="flex w-full items-center gap-2">
            <Dot state={s.state} />
            {i < steps.length - 1 && (
              <span
                aria-hidden="true"
                className={`hidden h-0.5 flex-1 rounded-full sm:block ${
                  s.state === 'done' ? 'bg-success' : 'bg-border'
                }`}
              />
            )}
          </span>
          <span
            className={`text-sm font-semibold ${
              s.state === 'upcoming' ? 'text-muted' : s.state === 'failed' ? 'text-danger' : ''
            }`}
          >
            {s.label}
          </span>
        </li>
      ))}
    </ol>
  )
}

function Dot({ state }: { state: StepState }) {
  const base = 'flex size-7 shrink-0 items-center justify-center rounded-full'
  if (state === 'done')
    return (
      <span className={`${base} bg-success text-surface`}>
        <Icon name="check" className="size-4" />
      </span>
    )
  if (state === 'failed')
    return (
      <span className={`${base} bg-danger text-surface`}>
        <Icon name="error" className="size-4" />
      </span>
    )
  if (state === 'current')
    return (
      <span className={`${base} bg-warning-bg text-warning`}>
        <Spinner label={null} />
      </span>
    )
  return <span className={`${base} border-2 border-dashed border-border`} />
}
