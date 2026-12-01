import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { handlers } from '../mocks/handlers'
import { renderApp } from '../test/renderApp'
import { server } from '../test/server'
import { makeToken } from '../test/tokens'

const realCheckout = handlers[0]!

/** Lets the first `n` checkouts fail with `respond`, then hands over to the fake gateway. Records keys. */
function failFirst(n: number, respond: () => Response) {
  const keys: (string | null)[] = []
  server.use(
    http.post('/v1/checkout', async (info) => {
      keys.push(info.request.headers.get('Idempotency-Key'))
      if (keys.length <= n) return respond()
      return realCheckout
        .run({ request: info.request, requestId: info.requestId })
        .then((r) => r!.response!)
    }),
  )
  return keys
}

const unavailable = () =>
  HttpResponse.json(
    { error: 'temporarily unavailable, retry with the same Idempotency-Key' },
    { status: 503, headers: { 'Retry-After': '0', 'X-Request-ID': 'req-503' } },
  )

async function openCheckout() {
  sessionStorage.setItem('vault.token', makeToken())
  renderApp('/')
  const user = userEvent.setup()
  const field = await screen.findByLabelText('Amount (USD)')
  const pay = async (amount: string) => {
    await user.clear(field)
    await user.type(field, amount)
    await user.click(screen.getByRole('button', { name: 'Pay' }))
  }
  return { user, field, pay }
}

describe('checkout', () => {
  it('pays and shows the order', async () => {
    const { pay } = await openCheckout()
    await pay('25')

    expect(await screen.findByRole('heading', { name: 'Payment complete' })).toBeInTheDocument()
    expect(screen.getByText('$25.00')).toBeInTheDocument()
    expect(screen.getByText('Paid')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /^[0-9a-f-]{36}$/ })).toHaveAttribute(
      'href',
      expect.stringMatching(/^\/orders\//),
    )
  })

  it('shows a decline over $10,000 as a result, not an error', async () => {
    const { pay } = await openCheckout()
    await pay('20,000')

    expect(await screen.findByRole('heading', { name: 'Payment declined' })).toBeInTheDocument()
    expect(screen.getByText(/nothing was charged/)).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('retries a failing checkout with the same key, and says so', async () => {
    // Two 503s, then a request held open until the test has seen the retry message.
    let release!: () => void
    const held = new Promise<void>((resolve) => (release = resolve))
    const keys = failFirst(2, unavailable)
    server.use(
      http.post('/v1/checkout', async (info) => {
        if (keys.length < 2) return undefined // fall through to failFirst's 503s
        keys.push(info.request.headers.get('Idempotency-Key'))
        await held
        return realCheckout
          .run({ request: info.request, requestId: info.requestId })
          .then((r) => r!.response!)
      }),
    )
    const { pay } = await openCheckout()
    await pay('25')

    expect(await screen.findByText('Retrying (2 of 3)…')).toBeInTheDocument()
    release()
    expect(await screen.findByRole('heading', { name: 'Payment complete' })).toBeInTheDocument()
    expect(keys).toHaveLength(3)
    expect(new Set(keys).size).toBe(1)
  })

  it('after the retries run out, "Try again" reuses the key and gets the order back', async () => {
    const keys = failFirst(4, unavailable)
    const { user, pay } = await openCheckout()
    await pay('25')

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('isn’t responding')
    expect(alert).toHaveTextContent('req-503')
    expect(alert).toHaveTextContent('safe to try again')

    await user.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('heading', { name: 'Payment complete' })).toBeInTheDocument()
    expect(keys).toHaveLength(5)
    expect(new Set(keys).size).toBe(1)
  })

  it('tells the person when a retry returns an earlier result', async () => {
    const keys = failFirst(0, unavailable)
    const { pay } = await openCheckout()
    await pay('25')
    await screen.findByRole('heading', { name: 'Payment complete' })

    // Replay the same attempt's key, as a retry after a lost response would.
    server.use(
      http.post('/v1/checkout', async (info) => {
        const request = new Request(info.request, { headers: new Headers(info.request.headers) })
        request.headers.set('Idempotency-Key', keys[0]!)
        return realCheckout.run({ request, requestId: info.requestId }).then((r) => r!.response!)
      }),
    )
    await pay('25')
    expect(await screen.findByText(/charged only once/)).toBeInTheDocument()
  })

  it('a double click sends one request', async () => {
    const keys = failFirst(0, unavailable)
    const { user, field } = await openCheckout()
    await user.type(field, '25')
    const button = screen.getByRole('button', { name: 'Pay' })
    await user.dblClick(button)

    await screen.findByRole('heading', { name: 'Payment complete' })
    expect(keys).toHaveLength(1)
    expect(screen.getByLabelText('Amount (USD)')).toHaveValue('')
    expect(screen.getByLabelText('Amount (USD)')).not.toHaveAttribute('aria-invalid')
  })

  it('a second click after the first payment finished does not pay again', async () => {
    const keys = failFirst(0, unavailable)
    const { user, pay } = await openCheckout()
    await pay('25')
    await screen.findByRole('heading', { name: 'Payment complete' })
    await user.click(screen.getByRole('button', { name: 'Pay' }))
    expect(keys).toHaveLength(1)
  })

  it('a new payment after a finished one gets a new key', async () => {
    const keys = failFirst(0, unavailable)
    const { pay } = await openCheckout()
    await pay('25')
    await screen.findByRole('heading', { name: 'Payment complete' })
    await pay('25')
    await waitFor(() => expect(keys).toHaveLength(2))
    expect(keys[0]).not.toBe(keys[1])
  })

  it('changing the amount after a failure starts a new attempt with a new key', async () => {
    const keys = failFirst(4, unavailable)
    const { pay } = await openCheckout()
    await pay('25')
    await screen.findByRole('button', { name: 'Try again' })

    await pay('30')
    await screen.findByRole('heading', { name: 'Payment complete' })
    expect(keys[4]).not.toBe(keys[0])
  })

  it('checks the amount before sending anything', async () => {
    const keys = failFirst(0, unavailable)
    const { pay } = await openCheckout()
    await pay('12.345')

    expect(screen.getByLabelText('Amount (USD)')).toHaveAccessibleDescription(/two decimal places/)
    expect(keys).toHaveLength(0)
  })

  it('shows a 400 from the server next to the field', async () => {
    failFirst(1, () =>
      HttpResponse.json({ error: 'amount too large for this account' }, { status: 400 }),
    )
    const { pay } = await openCheckout()
    await pay('25')

    expect(await screen.findByText('amount too large for this account')).toBeInTheDocument()
    expect(screen.getByLabelText('Amount (USD)')).toHaveAttribute('aria-invalid', 'true')
  })

  it('a reused key (422) is not retried and the next Pay uses a new key', async () => {
    const keys = failFirst(1, () =>
      HttpResponse.json(
        { error: 'idempotency key already used with a different amount' },
        { status: 422 },
      ),
    )
    const { pay } = await openCheckout()
    await pay('25')

    expect(await screen.findByRole('alert')).toHaveTextContent('nothing was charged')
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument()

    await pay('25')
    await screen.findByRole('heading', { name: 'Payment complete' })
    expect(keys).toHaveLength(2)
    expect(keys[1]).not.toBe(keys[0])
  })
})
