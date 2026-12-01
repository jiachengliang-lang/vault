import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { seedOrder } from '../mocks/handlers'
import { makeOrders } from '../test/orders'
import { renderApp } from '../test/renderApp'
import { server } from '../test/server'
import { makeToken } from '../test/tokens'
import { PAGE_SIZE } from './Orders'

function signedIn() {
  const token = makeToken()
  sessionStorage.setItem('vault.token', token)
  return token
}

const bodyRows = () => within(screen.getByRole('table')).getAllByRole('row').slice(1)

describe('order history', () => {
  it('lists orders newest first and loads more until there are none left', async () => {
    const token = signedIn()
    const orders = makeOrders(PAGE_SIZE + 5)
    for (const o of orders) seedOrder(token, o)
    renderApp('/orders')

    expect(await screen.findByRole('table', { name: /newest first/ })).toBeInTheDocument()
    expect(bodyRows()).toHaveLength(PAGE_SIZE)
    expect(within(bodyRows()[0]!).getByText('$1.00')).toBeInTheDocument() // the newest order
    expect(screen.getByRole('columnheader', { name: 'Amount' })).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Load more' }))
    expect(await screen.findByText('$25.00')).toBeInTheDocument()
    expect(bodyRows()).toHaveLength(PAGE_SIZE + 5)
    expect(screen.queryByRole('button', { name: 'Load more' })).not.toBeInTheDocument()
  })

  it('each row links to the order', async () => {
    const token = signedIn()
    const [order] = makeOrders(1)
    seedOrder(token, order!)
    renderApp('/orders')
    expect(await screen.findByRole('link', { name: /2026/ })).toHaveAttribute(
      'href',
      `/orders/${order!.order_id}`,
    )
  })

  it('shows an empty state that points to checkout', async () => {
    signedIn()
    renderApp('/orders')
    expect(await screen.findByText('No orders yet')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Make a payment' })).toHaveAttribute('href', '/')
  })

  it('shows an error with the request ID, and recovers on retry', async () => {
    const token = signedIn()
    seedOrder(token, makeOrders(1)[0]!)
    let fail = true
    server.use(
      http.get('/v1/orders', () =>
        fail
          ? HttpResponse.json(
              { error: 'boom' },
              { status: 400, headers: { 'X-Request-ID': 'req-9' } },
            )
          : undefined,
      ),
    )
    renderApp('/orders')

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('req-9')
    fail = false
    await userEvent.click(within(alert).getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('table')).toBeInTheDocument()
  })
})
