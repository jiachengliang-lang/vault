import type { Meta, StoryObj } from '@storybook/react-vite'
import { StatusBadge } from '../StatusBadge'
import { Badge } from './Badge'

const meta = {
  title: 'UI/Badge',
  component: Badge,
  args: { tone: 'neutral', children: 'Draft' },
  argTypes: { tone: { control: 'inline-radio' } },
} satisfies Meta<typeof Badge>
export default meta
type Story = StoryObj<typeof meta>

export const Neutral: Story = {}
export const Success: Story = { args: { tone: 'success', children: 'Paid' } }
export const Warning: Story = { args: { tone: 'warning', children: 'Pending' } }
export const Danger: Story = { args: { tone: 'danger', children: 'Declined' } }
export const LongText: Story = { args: { children: 'Awaiting manual review by support' } }

const statuses = (
  <div className="flex gap-2">
    <StatusBadge status="PAID" />
    <StatusBadge status="PENDING" />
    <StatusBadge status="FAILED" />
  </div>
)
/** The order statuses as the app shows them: text plus color, never color alone. */
export const OrderStatuses: Story = { render: () => statuses }
export const OrderStatusesDark: Story = { globals: { theme: 'dark' }, render: () => statuses }
