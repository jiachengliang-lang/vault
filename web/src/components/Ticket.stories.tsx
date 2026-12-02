import type { Meta, StoryObj } from '@storybook/react-vite'
import { StatusBadge } from './StatusBadge'
import { Ticket } from './Ticket'

const meta = {
  title: 'Components/Ticket',
  component: Ticket,
  args: { stubLabel: 'Ticket', stubValue: '8CC1-C7D5', children: null },
  decorators: [(Story) => <div className="max-w-xl">{Story()}</div>],
} satisfies Meta<typeof Ticket>
export default meta
type Story = StoryObj<typeof meta>

const paid = (
  <>
    <div className="flex items-center justify-between gap-3">
      <h2 className="text-xl font-bold">Payment complete</h2>
      <StatusBadge status="PAID" />
    </div>
    <p className="font-mono text-4xl font-semibold tracking-tight">$25.00</p>
    <p className="text-muted">
      This is the same payment as your earlier attempt, so you were charged only once.
    </p>
  </>
)

/** A paid checkout: the stub carries the attempt's number. */
export const Paid: Story = { args: { children: paid } }
export const Declined: Story = {
  args: {
    children: (
      <>
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-xl font-bold">Payment declined</h2>
          <StatusBadge status="FAILED" />
        </div>
        <p className="font-mono text-4xl font-semibold tracking-tight">$20,000.00</p>
        <p className="text-muted">The card was declined, so nothing was charged.</p>
      </>
    ),
  },
}
/** On order detail the stub shows the order's short number. */
export const OrderStub: Story = {
  args: { stubLabel: 'Order', stubValue: 'FA98-CD68', children: paid },
}
export const Dark: Story = { args: { children: paid }, globals: { theme: 'dark' } }
