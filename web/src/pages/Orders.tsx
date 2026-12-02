import { useInfiniteQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { listOrders } from '../api/vault'
import { useSession } from '../auth/useAuth'
import { ErrorMessage } from '../components/ErrorMessage'
import { StatusBadge } from '../components/StatusBadge'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { Spinner } from '../components/ui/Spinner'
import { formatDateTime } from '../lib/dates'
import { formatCents } from '../lib/money'
import { PageHeading } from '../components/PageHeading'
import { preloadOn } from '../pageModules'
import { Icon } from '../components/ui/Icon'
import { ticketNumber } from '../lib/ticket'

export const PAGE_SIZE = 20

export function Orders() {
  const { token } = useSession()
  const orders = useInfiniteQuery({
    queryKey: ['orders', 'list'],
    queryFn: ({ pageParam, signal }) =>
      listOrders(token, { limit: PAGE_SIZE, cursor: pageParam, signal }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.next_cursor,
  })

  const rows = orders.data?.pages.flatMap((p) => p.orders) ?? []

  return (
    <div className="space-y-8">
      <div className="space-y-2">
        <PageHeading>Orders</PageHeading>
        <p className="text-muted">Everything you’ve paid for, newest first.</p>
      </div>

      {orders.isPending && (
        <Card className="flex items-center gap-3 text-muted">
          <Spinner label={null} /> Loading orders…
        </Card>
      )}

      {orders.isError && rows.length === 0 && (
        <ErrorMessage title="Couldn’t load your orders" error={orders.error}>
          <Button variant="secondary" onClick={() => void orders.refetch()}>
            Try again
          </Button>
        </ErrorMessage>
      )}

      {orders.isSuccess && rows.length === 0 && (
        <div className="flex flex-col items-center gap-2 rounded-(--radius-card) border-2 border-dashed border-border px-6 py-12 text-center">
          <Icon name="ticket" className="size-8 -rotate-12 text-ticket-ink" />
          <p className="text-lg font-semibold">No orders yet</p>
          <p className="text-muted">
            Orders you pay for appear here.{' '}
            <Link to="/" className="font-semibold text-link underline hover:decoration-2">
              Make a payment
            </Link>
          </p>
        </div>
      )}

      {rows.length > 0 && (
        <Card flush className="overflow-hidden">
          <table className="w-full">
            <caption className="sr-only">Your orders, newest first</caption>
            <thead>
              <tr className="border-b border-border bg-sunken text-left text-sm text-muted">
                <th scope="col" className="px-4 py-3 font-semibold sm:px-6">
                  Date
                </th>
                <th scope="col" className="hidden px-4 py-3 font-semibold sm:table-cell sm:px-6">
                  Order
                </th>
                <th scope="col" className="px-4 py-3 text-right font-semibold sm:px-6">
                  Amount
                </th>
                <th scope="col" className="px-4 py-3 font-semibold sm:px-6">
                  Status
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((o) => (
                <tr
                  key={o.order_id}
                  className="border-b border-border transition-colors duration-150 last:border-0 hover:bg-sunken"
                >
                  <td className="px-4 py-3 sm:px-6">
                    <Link
                      to={`/orders/${o.order_id}`}
                      {...preloadOn('orderDetail')}
                      className="font-semibold text-link underline-offset-4 hover:underline"
                    >
                      {formatDateTime(o.created_at)}
                    </Link>
                  </td>
                  <td className="hidden px-4 py-3 sm:table-cell sm:px-6">
                    <span className="rounded-md bg-ticket px-2 py-0.5 font-mono text-sm font-semibold text-ticket-ink">
                      {ticketNumber(o.order_id)}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right font-mono font-semibold sm:px-6">
                    {formatCents(o.amount_cents)}
                  </td>
                  <td className="px-4 py-3 sm:px-6">
                    <StatusBadge status={o.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      {orders.isError && rows.length > 0 && (
        <ErrorMessage title="Couldn’t load more orders" error={orders.error} />
      )}

      {orders.hasNextPage && (
        <div className="flex justify-center">
          <Button
            variant="secondary"
            loading={orders.isFetchingNextPage}
            onClick={() => void orders.fetchNextPage()}
          >
            Load more
          </Button>
        </div>
      )}
    </div>
  )
}
