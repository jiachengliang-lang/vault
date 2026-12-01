import type { Meta, StoryObj } from '@storybook/react-vite'
import { Alert } from './Alert'

const meta = {
  title: 'UI/Alert',
  component: Alert,
  args: { tone: 'info', children: 'You were signed out because your token expired.' },
  argTypes: { tone: { control: 'inline-radio' } },
} satisfies Meta<typeof Alert>
export default meta
type Story = StoryObj<typeof meta>

export const Info: Story = {}
export const Success: Story = { args: { tone: 'success', children: 'Saved.' } }
export const Warning: Story = {
  args: { tone: 'warning', title: 'You have unsaved changes', children: 'Save or discard them.' },
}
export const Error: Story = {
  args: {
    tone: 'error',
    title: 'The payment service is unavailable',
    children: 'Request ID 7f3a9c. Try again in a moment.',
  },
}
export const TitleOnly: Story = {
  args: { title: 'Retrying (attempt 2 of 4)…', children: undefined },
}
export const LongText: Story = {
  args: {
    tone: 'error',
    title: 'Something went wrong while loading your order history',
    children:
      'The gateway did not answer within the time limit. Your orders are safe; nothing was charged by this request. If it keeps happening, include request ID 01JD8W7K3M5N2P9Q4R6S in a support ticket.',
  },
}
export const AllTonesDark: Story = {
  globals: { theme: 'dark' },
  render: () => (
    <div className="space-y-3">
      <Alert tone="info">Info</Alert>
      <Alert tone="success">Success</Alert>
      <Alert tone="warning">Warning</Alert>
      <Alert tone="error">Error</Alert>
    </div>
  ),
}
