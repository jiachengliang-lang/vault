import { useInfiniteQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { listOrders } from '../api/vault'
import { useSession } from '../auth/useAuth'
import { ErrorMessage } from '../components/ErrorMessage'
import { StatusBadge } from '../components/StatusBadge'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { Spinner } from '../components/ui/Spinner'
import { calendarParts, formatDateTime } from '../lib/dates'
import { PageHeader } from '../components/PageHeader'
import { Money } from '../components/Money'
import { preloadOn } from '../pageModules'
import { Icon } from '../components/ui/Icon'
import { ticketNumber } from '../lib/ticket'

export const PAGE_SIZE = 20

// One row's cells together read as a ticket: paper, a hairline top and bottom, rounded ends.
const cell =
  'border-y border-border bg-surface transition-colors duration-150 group-hover:bg-sunken'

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
    <div>
      <PageHeader title="Orders" lead="Everything you’ve paid for, newest first." />
      <div className="relative -mt-14 space-y-6">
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
          // Still a table underneath (screen readers get columns and headers), drawn as a stack of
          // ticket-like rows: a calendar block, the date, the order's number, the money, the status.
          <table className="-my-2.5 w-full border-separate border-spacing-y-2.5">
            <caption className="sr-only">Your orders, newest first</caption>
            <thead className="sr-only">
              <tr>
                <th scope="col">Date</th>
                <th scope="col">Amount</th>
                <th scope="col" className="hidden sm:table-cell">
                  Status
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((o) => {
                const cal = calendarParts(o.created_at)
                return (
                  <tr key={o.order_id} className="group relative">
                    {/* The cell holds a named link and text; the rule misreads it as an unlabeled control. */}
                    {/* oxlint-disable-next-line jsx-a11y/control-has-associated-label */}
                    <td className={`${cell} rounded-l-(--radius-card) border-l py-3 pr-2 pl-3`}>
                      <div className="flex items-center gap-3.5">
                        <span
                          aria-hidden="true"
                          className="flex w-12 shrink-0 flex-col items-center rounded-xl bg-ticket py-1.5 text-ticket-ink"
                        >
                          <span className="text-[0.6875rem] leading-none font-bold tracking-wide">
                            {cal.month}
                          </span>
                          <span className="text-xl leading-tight font-bold">{cal.day}</span>
                        </span>
                        <span className="min-w-0 space-y-0.5">
                          <Link
                            to={`/orders/${o.order_id}`}
                            {...preloadOn('orderDetail')}
                            className="block font-semibold text-fg underline-offset-4 group-hover:underline after:absolute after:inset-0"
                          >
                            {formatDateTime(o.created_at)}
                          </Link>
                          <span className="block font-mono text-sm text-muted">
                            Order {ticketNumber(o.order_id)}
                          </span>
                        </span>
                      </div>
                    </td>
                    <td
                      className={`${cell} py-3 pr-4 text-right sm:pr-6 max-sm:rounded-r-(--radius-card) max-sm:border-r`}
                    >
                      <span className="block text-xl font-bold">
                        <Money cents={o.amount_cents} />
                      </span>
                      <span className="mt-1 inline-block sm:hidden">
                        <StatusBadge status={o.status} />
                      </span>
                    </td>
                    <td
                      className={`${cell} hidden w-32 rounded-r-(--radius-card) border-r py-3 pr-5 sm:table-cell`}
                    >
                      <StatusBadge status={o.status} />
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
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
    </div>
  )
}
