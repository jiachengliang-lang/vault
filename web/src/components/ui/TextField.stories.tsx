import type { Meta, StoryObj } from '@storybook/react-vite'
import { TextField } from './TextField'

// TextField's props are a union (input or textarea), so the story types come from the component
// rather than from `meta`.
const meta: Meta<typeof TextField> = {
  title: 'UI/TextField',
  component: TextField,
  args: { label: 'Amount (USD)', placeholder: '25.00' },
  decorators: [(Story) => <div className="max-w-sm">{Story()}</div>],
}
export default meta
type Story = StoryObj<typeof TextField>

export const Default: Story = {}
export const WithHint: Story = { args: { hint: 'Up to $1,000,000, two decimal places at most.' } }
export const WithError: Story = {
  args: { defaultValue: '1.234', error: 'Use at most two decimal places.' },
}
export const HintAndError: Story = {
  args: {
    defaultValue: '1.234',
    hint: 'Up to $1,000,000.',
    error: 'Use at most two decimal places.',
  },
}
export const Disabled: Story = { args: { disabled: true, defaultValue: '25.00' } }
export const Multiline: Story = {
  args: { label: 'Access token', multiline: true, rows: 4, placeholder: 'eyJhbGciOi…' },
}
export const LongText: Story = {
  args: {
    label: 'Shipping address, including apartment, suite, unit, building and floor',
    defaultValue: '2600 Bancroft Way, Apartment 4B, Berkeley, California 94704, United States',
    error: 'This address is longer than the shipping provider accepts; shorten the street line.',
  },
}
export const Dark: Story = { ...WithError, globals: { theme: 'dark' } }
