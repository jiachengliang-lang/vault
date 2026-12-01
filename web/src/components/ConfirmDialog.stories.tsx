import type { Meta, StoryObj } from '@storybook/react-vite'
import { useState } from 'react'
import type { ComponentProps } from 'react'
import { ConfirmDialog } from './ConfirmDialog'
import { Alert } from './ui/Alert'
import { Button } from './ui/Button'

const meta = {
  title: 'Components/ConfirmDialog',
  component: ConfirmDialog,
  args: {
    open: true,
    title: 'Delete your account?',
    children: <p>This destroys your encryption key. It cannot be undone.</p>,
    confirmLabel: 'Delete account',
    confirmText: 'DELETE',
    onConfirm: () => {},
    onCancel: () => {},
  },
} satisfies Meta<typeof ConfirmDialog>
export default meta
type Story = StoryObj<typeof meta>

function WithOpener(args: ComponentProps<typeof ConfirmDialog>) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button variant="danger" onClick={() => setOpen(true)}>
        Delete account
      </Button>
      <ConfirmDialog
        {...args}
        open={open}
        onCancel={() => setOpen(false)}
        onConfirm={() => setOpen(false)}
      />
    </>
  )
}

/** Opens from a button, as on the profile page; focus returns to the button when it closes. */
export const Interactive: Story = { render: (args) => <WithOpener {...args} /> }
export const Open: Story = {}
export const Busy: Story = { args: { busy: true } }
export const WithError: Story = {
  args: { error: <Alert tone="error">Could not delete the account. Request ID 7f3a9c.</Alert> },
}
export const Dark: Story = { globals: { theme: 'dark' } }
