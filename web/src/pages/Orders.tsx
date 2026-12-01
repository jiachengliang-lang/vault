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
    <div className="space-y-6">
      <PageHeading>Orders</PageHeading>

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
        <Card className="space-y-2 text-center">
          <p className="font-medium">No orders yet</p>
          <p className="text-muted">
            Orders you pay for appear here.{' '}
            <Link to="/" className="font-medium text-accent underline underline-offset-4">
              Make a payment
            </Link>
          </p>
        </Card>
      )}

      {rows.length > 0 && (
        <Card className="p-0 sm:p-0">
          <table className="w-full text-sm">
            <caption className="sr-only">Your orders, newest first</caption>
            <thead>
              <tr className="border-b border-border text-left text-muted">
                <th scope="col" className="px-4 py-3 font-medium sm:px-6">
                  Date
                </th>
                <th scope="col" className="px-4 py-3 text-right font-medium sm:px-6">
                  Amount
                </th>
                <th scope="col" className="px-4 py-3 font-medium sm:px-6">
                  Status
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((o) => (
                <tr key={o.order_id} className="border-b border-border last:border-0">
                  <td className="px-4 py-3 sm:px-6">
                    <Link
                      to={`/orders/${o.order_id}`}
                      {...preloadOn('orderDetail')}
                      className="font-medium text-accent underline-offset-4 hover:underline"
                    >
                      {formatDateTime(o.created_at)}
                    </Link>
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums sm:px-6">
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
