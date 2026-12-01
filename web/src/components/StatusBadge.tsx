import type { OrderStatus } from '../api/schemas'
import { Badge } from './ui/Badge'

const labels: Record<OrderStatus, { text: string; tone: 'success' | 'warning' | 'danger' }> = {
  PAID: { text: 'Paid', tone: 'success' },
  PENDING: { text: 'Pending', tone: 'warning' },
  FAILED: { text: 'Declined', tone: 'danger' },
}

/** An order's status as text plus color, never color alone. */
export function StatusBadge({ status }: { status: OrderStatus }) {
  const { text, tone } = labels[status]
  return <Badge tone={tone}>{text}</Badge>
}
