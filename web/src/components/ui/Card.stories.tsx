import type { Meta, StoryObj } from '@storybook/react-vite'
import { StatusBadge } from '../StatusBadge'
import { Button } from './Button'
import { Card } from './Card'

const meta = {
  title: 'UI/Card',
  component: Card,
  decorators: [(Story) => <div className="max-w-lg">{Story()}</div>],
} satisfies Meta<typeof Card>
export default meta
type Story = StoryObj<typeof meta>

const content = (
  <>
    <div className="flex items-center justify-between gap-3">
      <h2 className="text-lg font-semibold">Payment complete</h2>
      <StatusBadge status="PAID" />
    </div>
    <p className="text-3xl font-semibold tabular-nums">$25.00</p>
    <Button variant="secondary">View order</Button>
  </>
)

export const Default: Story = { args: { className: 'space-y-3', children: content } }
export const Empty: Story = {
  args: {
    children: <p className="text-muted">No orders yet. Your first checkout will show up here.</p>,
  },
}
export const LongText: Story = {
  args: {
    children: (
      <p>
        Deleting your account destroys the key that encrypts your email and address, so that data
        can never be read again, by you, by support staff, or by anyone with a copy of the database
        or its backups. Your order history is kept for accounting, without any personal details.
      </p>
    ),
  },
}
export const Dark: Story = { ...Default, globals: { theme: 'dark' } }
