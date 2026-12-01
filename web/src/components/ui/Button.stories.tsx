import type { Meta, StoryObj } from '@storybook/react-vite'
import { Button } from './Button'

const meta = {
  title: 'UI/Button',
  component: Button,
  args: { children: 'Pay', variant: 'primary' },
  argTypes: { variant: { control: 'inline-radio' } },
} satisfies Meta<typeof Button>
export default meta
type Story = StoryObj<typeof meta>

export const Primary: Story = {}
export const Secondary: Story = { args: { variant: 'secondary', children: 'Cancel' } }
export const Danger: Story = { args: { variant: 'danger', children: 'Delete account' } }
export const Ghost: Story = { args: { variant: 'ghost', children: 'Sign out' } }
export const Loading: Story = { args: { loading: true, children: 'Paying…' } }
export const Disabled: Story = { args: { disabled: true } }
export const LongText: Story = {
  args: { children: 'Pay the full outstanding balance on this account now, including fees' },
  decorators: [(Story) => <div className="max-w-xs">{Story()}</div>],
}
export const AllVariantsDark: Story = {
  globals: { theme: 'dark' },
  render: () => (
    <div className="flex flex-wrap gap-3">
      <Button>Primary</Button>
      <Button variant="secondary">Secondary</Button>
      <Button variant="danger">Danger</Button>
      <Button variant="ghost">Ghost</Button>
      <Button loading>Loading</Button>
      <Button disabled>Disabled</Button>
    </div>
  ),
}
