import { useQuery, useQueryClient } from '@tanstack/react-query'
import type { InfiniteData, QueryClient, UseQueryResult } from '@tanstack/react-query'
import { Link, useParams } from 'react-router-dom'
import { ApiError } from '../api/client'
import { getOrder } from '../api/vault'
import { useSession } from '../auth/useAuth'
import type { Order, OrderPage } from '../api/schemas'
import { ErrorMessage } from '../components/ErrorMessage'
import { PageHeader } from '../components/PageHeader'
import { Money } from '../components/Money'
import { OrderProgress } from '../components/OrderProgress'
import { StatusBadge } from '../components/StatusBadge'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { Spinner } from '../components/ui/Spinner'
import { formatDateTime } from '../lib/dates'
import { ticketNumber } from '../lib/ticket'
import { Ticket } from '../components/Ticket'
import { Icon } from '../components/ui/Icon'

/** How often a PENDING order is checked again. On AWS the reconciler finishes stuck orders. */
export const POLL_MS = 2000

const backLink = (
  <Link
    to="/orders"
    className="inline-flex items-center gap-1.5 font-semibold text-shell-fg underline-offset-4 hover:underline"
  >
    <Icon name="arrowLeft" className="size-4" />
    All orders
  </Link>
)

function findInHistory(queryClient: QueryClient, id: string): Order | undefined {
  const history = queryClient.getQueryData<InfiniteData<OrderPage>>(['orders', 'list'])
  return history?.pages.flatMap((p) => p.orders).find((o) => o.order_id === id)
}

export function OrderDetail() {
  const { token } = useSession()
  const { id = '' } = useParams()
  const queryClient = useQueryClient()
  const order = useQuery({
    queryKey: ['orders', 'detail', id],
    queryFn: ({ signal }) => getOrder(token, id, signal),
    // Coming from the history page, the order is already in the list's cache: show it at once.
    initialData: () => findInHistory(queryClient, id),
    initialDataUpdatedAt: () => queryClient.getQueryState(['orders', 'list'])?.dataUpdatedAt,
    // A paid or declined order never changes again, so it is never refetched. A pending one is
    // always stale, so it is checked on arrival and then polled until it settles.
    staleTime: (q) => (q.state.data?.status === 'PENDING' ? 0 : Infinity),
    refetchInterval: (q) => (q.state.data?.status === 'PENDING' ? POLL_MS : false),
  })

  // One heading for every state, so it stays mounted (and keeps focus) when loading finishes.
  const notFound = order.error instanceof ApiError && order.error.status === 404
  return (
    <div>
      <PageHeader title={notFound ? 'Order not found' : 'Order'} before={backLink} />
      <div className="relative -mt-14 max-w-3xl">
        <OrderBody order={order} />
      </div>
    </div>
  )
}

function OrderBody({ order }: { order: UseQueryResult<Order> }) {
  if (order.isPending) {
    return (
      <Card className="flex items-center gap-3 text-muted">
        <Spinner label={null} /> Loading order…
      </Card>
    )
  }

  if (order.isError) {
    // The gateway answers 404 for someone else's order too, so never suggest it exists.
    if (order.error instanceof ApiError && order.error.status === 404) {
      return (
        <Card>
          <p className="text-muted">There’s no order with this ID in your account.</p>
        </Card>
      )
    }
    return (
      <ErrorMessage title="Couldn’t load this order" error={order.error}>
        <Button variant="secondary" onClick={() => void order.refetch()}>
          Try again
        </Button>
      </ErrorMessage>
    )
  }

  const o = order.data
  return (
    <Ticket stubLabel="Order" stubValue={ticketNumber(o.order_id)}>
      <div className="flex items-center justify-between gap-3" aria-live="polite">
        <p className="text-5xl font-bold tracking-tight">
          <Money cents={o.amount_cents} />
        </p>
        <StatusBadge status={o.status} />
      </div>
      <OrderProgress status={o.status} />
      {o.status === 'PENDING' && (
        <p className="flex items-center gap-2 text-muted">
          <Spinner label={null} /> Waiting for the payment to finish. This page updates on its own.
        </p>
      )}
      <dl className="grid gap-x-6 gap-y-2 border-t border-border pt-4 sm:grid-cols-[auto_1fr]">
        <dt className="text-sm font-semibold text-muted">Placed</dt>
        <dd>{formatDateTime(o.created_at)}</dd>
        <dt className="text-sm font-semibold text-muted">Order ID</dt>
        <dd className="font-mono text-sm break-all">{o.order_id}</dd>
      </dl>
    </Ticket>
  )
}
