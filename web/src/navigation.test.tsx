import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { seedOrder } from './mocks/handlers'
import { makeOrders } from './test/orders'
import { renderApp } from './test/renderApp'
import { makeToken } from './test/tokens'

function signIn() {
  const token = makeToken()
  sessionStorage.setItem('vault.token', token)
  return token
}

describe('page changes are announced', () => {
  it('the first page sets the title but leaves focus at the top of the document', async () => {
    signIn()
    renderApp('/')
    const heading = await screen.findByRole('heading', { level: 1, name: 'Checkout' })
    await waitFor(() => expect(document.title).toBe('Checkout · Vault'))
    expect(heading).not.toHaveFocus()
  })

  it('navigating moves focus to the new page heading and updates the title', async () => {
    signIn()
    const user = userEvent.setup()
    renderApp('/')
    await screen.findByRole('heading', { level: 1, name: 'Checkout' })

    await user.click(screen.getByRole('link', { name: 'Orders' }))
    const orders = await screen.findByRole('heading', { level: 1, name: 'Orders' })
    await waitFor(() => expect(orders).toHaveFocus())
    await waitFor(() => expect(document.title).toBe('Orders · Vault'))

    await user.click(screen.getByRole('link', { name: 'Profile' }))
    const profile = await screen.findByRole('heading', { level: 1, name: 'Profile' })
    await waitFor(() => expect(profile).toHaveFocus())
    await waitFor(() => expect(document.title).toBe('Profile · Vault'))
  })

  it('order detail keeps focus on its heading when it finishes loading', async () => {
    const token = signIn()
    const [order] = makeOrders(1)
    seedOrder(token, order!)
    const user = userEvent.setup()
    renderApp('/orders')

    await screen.findByRole('table')
    await user.click(screen.getByRole('link', { name: /2026/ })) // the row links on its date
    await screen.findByText(order!.order_id)
    await waitFor(() =>
      expect(screen.getByRole('heading', { level: 1, name: 'Order' })).toHaveFocus(),
    )
  })

  it('a signed-out visitor sent to sign-in lands on its heading', async () => {
    renderApp('/orders')
    const signInHeading = await screen.findByRole('heading', { level: 1, name: 'Sign in' })
    await waitFor(() => expect(signInHeading).toHaveFocus())
    await waitFor(() => expect(document.title).toBe('Sign in · Vault'))
  })
})
