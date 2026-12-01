import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it, vi } from 'vitest'
import { seedOrder } from '../mocks/handlers'
import { makeOrders } from '../test/orders'
import { renderApp } from '../test/renderApp'
import { server } from '../test/server'
import { makeToken } from '../test/tokens'
import { POLL_MS } from './OrderDetail'

function signedIn() {
  const token = makeToken()
  sessionStorage.setItem('vault.token', token)
  return token
}

describe('order detail', () => {
  it('shows the order', async () => {
    const token = signedIn()
    const order = makeOrders(1)[0]!
    seedOrder(token, order)
    renderApp(`/orders/${order.order_id}`)

    expect(await screen.findByText('$1.00')).toBeInTheDocument()
    expect(screen.getByText('Paid')).toBeInTheDocument()
    expect(screen.getByText(order.order_id)).toBeInTheDocument()
  })

  it('checks a pending order again until it finishes', async () => {
    signedIn()
    const order = makeOrders(1, 'PENDING')[0]!
    let calls = 0
    server.use(
      http.get('/v1/orders/:id', () => {
        calls++
        return HttpResponse.json({ ...order, status: calls < 2 ? 'PENDING' : 'PAID' })
      }),
    )
    renderApp(`/orders/${order.order_id}`)

    expect(await screen.findByText('Pending')).toBeInTheDocument()
    expect(screen.getByText(/updates on its own/)).toBeInTheDocument()
    expect(await screen.findByText('Paid', {}, { timeout: POLL_MS + 2000 })).toBeInTheDocument()
    expect(screen.queryByText(/updates on its own/)).not.toBeInTheDocument()
  })

  it('says "not found" for an order that isn’t yours, never "forbidden"', async () => {
    const mine = signedIn()
    const theirs = makeOrders(1)[0]!
    seedOrder(`${mine}-someone-else`, theirs)
    renderApp(`/orders/${theirs.order_id}`)

    expect(await screen.findByRole('heading', { name: 'Order not found' })).toBeInTheDocument()
    expect(screen.queryByText(/forbidden|permission/i)).not.toBeInTheDocument()
  })

  it('opens from the history page with no request, and never refetches a paid order', async () => {
    const token = signedIn()
    const [order] = makeOrders(1, 'PAID')
    seedOrder(token, order!)
    let detailRequests = 0
    server.use(
      http.get('/v1/orders/:id', () => {
        detailRequests++ // then falls through to the fake gateway
      }),
    )
    const user = userEvent.setup()
    renderApp('/orders')
    await screen.findByRole('table')

    await user.click(screen.getByRole('link', { name: /2026/ }))
    expect(await screen.findByText(order!.order_id)).toBeInTheDocument()
    await user.click(screen.getByRole('link', { name: '← All orders' }))
    await user.click(await screen.findByRole('link', { name: /2026/ }))
    await screen.findByText(order!.order_id)
    expect(detailRequests).toBe(0)
  })

  it('a pending order from the history page is checked again at once', async () => {
    const token = signedIn()
    const [order] = makeOrders(1, 'PENDING')
    seedOrder(token, order!)
    let detailRequests = 0
    server.use(
      http.get('/v1/orders/:id', () => {
        detailRequests++
      }),
    )
    const user = userEvent.setup()
    renderApp('/orders')
    await screen.findByRole('table')
    await user.click(screen.getByRole('link', { name: /2026/ }))
    await screen.findByText(order!.order_id)
    await vi.waitFor(() => expect(detailRequests).toBeGreaterThan(0))
  })
})
