import type { Meta, StoryObj } from '@storybook/react-vite'
import { Spinner } from './Spinner'

const meta = {
  title: 'UI/Spinner',
  component: Spinner,
} satisfies Meta<typeof Spinner>
export default meta
type Story = StoryObj<typeof meta>

/** Announces "Loading" to screen readers. */
export const Default: Story = {}
export const CustomLabel: Story = { args: { label: 'Loading orders' } }
/** Beside visible text that already says what is loading, so it is hidden from screen readers. */
export const BesideText: Story = {
  render: () => (
    <p className="flex items-center gap-2 text-muted">
      <Spinner label={null} /> Loading your profile…
    </p>
  ),
}
export const Dark: Story = { ...BesideText, globals: { theme: 'dark' } }
