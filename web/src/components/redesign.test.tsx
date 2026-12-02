import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { renderApp } from '../test/renderApp'
import { makeToken } from '../test/tokens'
import { Money } from './Money'
import { OrderProgress } from './OrderProgress'

describe('Money', () => {
  it('reads as one plain amount, while the raised cents are hidden from assistive tech', () => {
    const { container } = render(<Money cents={2500} />)
    expect(screen.getByText('$25.00')).toHaveClass('sr-only')
    expect(container.querySelector('[aria-hidden="true"]')).toHaveTextContent('$2500')
  })
})

describe('OrderProgress', () => {
  it('marks the step in progress for a pending order', () => {
    render(<OrderProgress status="PENDING" />)
    const steps = screen.getAllByRole('listitem')
    expect(steps.map((s) => s.textContent)).toEqual([
      'Created',
      'Waiting on payment',
      'Charged once',
    ])
    expect(steps[1]).toHaveAttribute('aria-current', 'step')
  })

  it('ends in "Declined" for a declined order', () => {
    render(<OrderProgress status="FAILED" />)
    expect(screen.getAllByRole('listitem').at(-1)).toHaveTextContent('Declined')
    expect(screen.queryByRole('listitem', { current: 'step' })).not.toBeInTheDocument()
  })
})

describe('checkout quick amounts', () => {
  it('fills the amount and the total in one click', async () => {
    sessionStorage.setItem('vault.token', makeToken())
    const user = userEvent.setup()
    renderApp('/')
    await user.click(await screen.findByRole('button', { name: /\$100/ }))
    expect(screen.getByLabelText('Amount (USD)')).toHaveValue('100.00')
    expect(screen.getAllByText('$100.00').length).toBeGreaterThan(0)
    await user.click(screen.getByRole('button', { name: 'Pay' }))
    expect(await screen.findByRole('heading', { name: 'Payment complete' })).toBeInTheDocument()
  })
})
