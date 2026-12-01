import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { seedOrder } from './mocks/handlers'
import { axeViolations } from './test/axe'
import { makeOrders } from './test/orders'
import { renderApp } from './test/renderApp'
import { makeToken } from './test/tokens'

// One axe scan per page and per state that changes the markup (errors, results, dialogs).
function signIn() {
  const token = makeToken()
  sessionStorage.setItem('vault.token', token)
  return token
}

describe('accessibility (axe)', () => {
  it('sign-in page, empty and with an error', async () => {
    renderApp('/signin')
    await screen.findByRole('heading', { level: 1 })
    expect(await axeViolations()).toEqual([])

    await userEvent.type(screen.getByLabelText('Access token'), 'not-a-token')
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(screen.getByLabelText('Access token')).toHaveAttribute('aria-invalid', 'true')
    expect(await axeViolations()).toEqual([])
  })

  it('checkout, empty, invalid and paid', async () => {
    signIn()
    const user = userEvent.setup()
    renderApp('/')
    await screen.findByLabelText('Amount (USD)')
    expect(await axeViolations()).toEqual([])

    await user.type(screen.getByLabelText('Amount (USD)'), '1.234')
    await user.click(screen.getByRole('button', { name: 'Pay' }))
    expect(screen.getByLabelText('Amount (USD)')).toHaveAttribute('aria-invalid', 'true')
    expect(await axeViolations()).toEqual([])

    await user.clear(screen.getByLabelText('Amount (USD)'))
    await user.type(screen.getByLabelText('Amount (USD)'), '25')
    await user.click(screen.getByRole('button', { name: 'Pay' }))
    await screen.findByRole('heading', { name: 'Payment complete' })
    expect(await axeViolations()).toEqual([])
  })

  it('order history, with orders and empty', async () => {
    const token = signIn()
    for (const o of makeOrders(3)) seedOrder(token, o)
    const { unmount } = renderApp('/orders')
    await screen.findByRole('table')
    expect(await axeViolations()).toEqual([])
    unmount()

    sessionStorage.setItem('vault.token', makeToken({ sub: crypto.randomUUID() }))
    renderApp('/orders')
    await screen.findByText(/no orders yet/i)
    expect(await axeViolations()).toEqual([])
  })

  it('order detail, found and not found', async () => {
    const token = signIn()
    const [order] = makeOrders(1)
    seedOrder(token, order!)
    const { unmount } = renderApp(`/orders/${order!.order_id}`)
    await screen.findByText('$1.00')
    expect(await axeViolations()).toEqual([])
    unmount()

    renderApp(`/orders/${crypto.randomUUID()}`)
    await screen.findByText(/order not found/i)
    expect(await axeViolations()).toEqual([])
  })

  it('profile, with validation errors and the delete dialog open', async () => {
    signIn()
    const user = userEvent.setup()
    renderApp('/profile')
    const email = await screen.findByLabelText('Email')
    expect(await axeViolations()).toEqual([])

    await user.type(email, 'not-an-email')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(email).toHaveAttribute('aria-invalid', 'true')
    expect(await axeViolations()).toEqual([])

    await user.click(screen.getByRole('button', { name: 'Delete account' }))
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(await axeViolations()).toEqual([])
  })

  it('not-found page', async () => {
    renderApp('/no-such-page')
    await screen.findByRole('heading', { level: 1 })
    expect(await axeViolations()).toEqual([])
  })
})
