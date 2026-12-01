import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { renderApp } from '../test/renderApp'
import { server } from '../test/server'
import { makeToken } from '../test/tokens'

async function openProfile() {
  sessionStorage.setItem('vault.token', makeToken())
  const result = renderApp('/profile')
  const user = userEvent.setup()
  const email = await screen.findByLabelText('Email')
  return { ...result, user, email, address: screen.getByLabelText('Address') }
}

describe('profile', () => {
  it('a new user (404) gets an empty form, not an error', async () => {
    const { email } = await openProfile()
    expect(email).toHaveValue('')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
  })

  it('saves, says so, and shows the saved values after a reload', async () => {
    const { user, email, address, unmount } = await openProfile()
    await user.type(email, 'ada@example.com')
    await user.type(address, '1 Infinite Loop')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(await screen.findByText('Saved.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled() // nothing left to save

    unmount()
    renderApp('/profile')
    expect(await screen.findByLabelText('Email')).toHaveValue('ada@example.com')
  })

  it('checks the fields before sending, links each error to its field, and focuses the first', async () => {
    let puts = 0
    server.use(http.put('/v1/me/profile', () => void puts++))
    const { user, email, address } = await openProfile()
    await user.type(email, 'not-an-email')
    await user.type(address, 'x'.repeat(201))
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(email).toHaveAccessibleDescription(/valid email/)
    expect(address).toHaveAccessibleDescription(/under 200/)
    await waitFor(() => expect(email).toHaveFocus())
    expect(puts).toBe(0)
  })

  it('shows a 400 from the server above the Save button', async () => {
    server.use(
      http.put('/v1/me/profile', () =>
        HttpResponse.json({ error: 'email domain not allowed' }, { status: 400 }),
      ),
    )
    const { user, email } = await openProfile()
    await user.type(email, 'ada@example.com')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('email domain not allowed')
  })

  it('asks before leaving with unsaved changes', async () => {
    const { user, email, router } = await openProfile()
    await user.type(email, 'ada@example.com')
    await user.click(screen.getByRole('link', { name: 'Orders' }))

    expect(await screen.findByText('You have unsaved changes')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Stay' }))
    expect(router.state.location.pathname).toBe('/profile')

    await user.click(screen.getByRole('link', { name: 'Orders' }))
    await user.click(await screen.findByRole('button', { name: 'Leave without saving' }))
    expect(await screen.findByRole('heading', { name: 'Orders' })).toBeInTheDocument()
  })
})

describe('delete account', () => {
  it('needs DELETE typed, then deletes and signs out with a confirmation', async () => {
    let deletes = 0
    server.use(
      http.delete('/v1/me', () => {
        deletes++
        return new HttpResponse(null, { status: 204 })
      }),
    )
    const { user } = await openProfile()
    await user.click(screen.getByRole('button', { name: 'Delete account' }))

    await screen.findByRole('dialog', { name: 'Delete your account?' })
    const confirm = screen.getAllByRole('button', { name: 'Delete account' }).at(-1)!
    expect(confirm).toBeDisabled()
    await user.type(screen.getByLabelText('Type DELETE to confirm'), 'delete')
    expect(confirm).toBeDisabled() // exact match only
    await user.clear(screen.getByLabelText('Type DELETE to confirm'))
    await user.type(screen.getByLabelText('Type DELETE to confirm'), 'DELETE')
    await user.click(confirm)

    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument()
    expect(screen.getByText(/account was deleted/)).toBeInTheDocument()
    expect(sessionStorage.getItem('vault.token')).toBeNull()
    expect(deletes).toBe(1)
  })

  it('cancel closes the dialog without deleting', async () => {
    let deletes = 0
    server.use(http.delete('/v1/me', () => void deletes++))
    const { user } = await openProfile()
    await user.click(screen.getByRole('button', { name: 'Delete account' }))
    await screen.findByRole('dialog')
    await user.click(screen.getByRole('button', { name: 'Cancel' }))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(deletes).toBe(0)
  })
})
