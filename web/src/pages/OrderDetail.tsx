import { useQuery } from '@tanstack/react-query'
import { Link, useParams } from 'react-router-dom'
import { ApiError } from '../api/client'
import { getOrder } from '../api/vault'
import { useSession } from '../auth/useAuth'
import { ErrorMessage } from '../components/ErrorMessage'
import { StatusBadge } from '../components/StatusBadge'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { Spinner } from '../components/ui/Spinner'
import { formatDateTime } from '../lib/dates'
import { formatCents } from '../lib/money'

/** How often a PENDING order is checked again. On AWS the reconciler finishes stuck orders. */
export const POLL_MS = 2000

const backLink = (
  <Link to="/orders" className="text-sm font-medium text-accent underline-offset-4 hover:underline">
    ← All orders
  </Link>
)

export function OrderDetail() {
  const { token } = useSession()
  const { id = '' } = useParams()
  const order = useQuery({
    queryKey: ['orders', 'detail', id],
    queryFn: ({ signal }) => getOrder(token, id, signal),
    refetchInterval: (q) => (q.state.data?.status === 'PENDING' ? POLL_MS : false),
  })

  if (order.isPending) {
    return (
      <div className="space-y-6">
        {backLink}
        <Card className="flex items-center gap-3 text-muted">
          <Spinner label={null} /> Loading order…
        </Card>
      </div>
    )
  }

  if (order.isError) {
    // The gateway answers 404 for someone else's order too, so never suggest it exists.
    const notFound = order.error instanceof ApiError && order.error.status === 404
    return (
      <div className="space-y-6">
        {backLink}
        <h1 className="text-2xl font-semibold">{notFound ? 'Order not found' : 'Order'}</h1>
        {notFound ? (
          <Card>
            <p className="text-muted">There’s no order with this ID in your account.</p>
          </Card>
        ) : (
          <ErrorMessage title="Couldn’t load this order" error={order.error}>
            <Button variant="secondary" onClick={() => void order.refetch()}>
              Try again
            </Button>
          </ErrorMessage>
        )}
      </div>
    )
  }

  const o = order.data
  return (
    <div className="space-y-6">
      {backLink}
      <h1 className="text-2xl font-semibold">Order</h1>
      <Card className="space-y-4">
        <div className="flex items-center justify-between gap-3" aria-live="polite">
          <p className="text-3xl font-semibold tabular-nums">{formatCents(o.amount_cents)}</p>
          <StatusBadge status={o.status} />
        </div>
        {o.status === 'PENDING' && (
          <p className="flex items-center gap-2 text-muted">
            <Spinner label={null} /> Waiting for the payment to finish. This page updates on its
            own.
          </p>
        )}
        <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[auto_1fr]">
          <dt className="text-muted">Placed</dt>
          <dd>{formatDateTime(o.created_at)}</dd>
          <dt className="text-muted">Order ID</dt>
          <dd className="font-mono break-all">{o.order_id}</dd>
        </dl>
      </Card>
    </div>
  )
}
