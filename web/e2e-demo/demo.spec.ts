import type { Page } from '@playwright/test'
import { expect, expectNoAxeViolations, test } from '../e2e/fixtures.ts'

async function pay(page: Page, dollars: string) {
  await page.getByLabel('Amount (USD)').fill(dollars)
  await page.getByRole('button', { name: 'Pay' }).click()
}

test('a visitor lands signed in, with the demo explained', async ({ page }) => {
  await page.goto('/')
  const banner = page.getByRole('complementary', { name: 'Demo' })
  await expect(banner).toContainText('the back end is simulated in your browser')
  await expect(banner.getByRole('link', { name: 'repository' })).toHaveAttribute(
    'href',
    /github\.com\/.+\/vault/,
  )
  await expect(page.getByRole('heading', { level: 1, name: 'Checkout' })).toBeVisible()
  await expectNoAxeViolations(page)
})

test('an outage: retries reuse one key, and the order is charged once', async ({ page }) => {
  test.slow() // the page backs off 1 s, 2 s, then 4 s
  await page.goto('/')
  await pay(page, '25')
  await expect(page.getByRole('heading', { name: 'Payment complete' })).toBeVisible()
  await expect(page.getByRole('list', { name: 'Your payment attempts' })).toContainText('1 request')

  await page.getByRole('switch', { name: 'Simulate a payment outage' }).check()
  await pay(page, '10')
  await expect(page.getByText(/Retrying \(1 of 3\)/)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible({ timeout: 15_000 })
  await expectNoAxeViolations(page)

  await page.getByRole('switch', { name: 'Simulate a payment outage' }).uncheck()
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(page.getByText('so you were charged only once')).toBeVisible()

  // The banner counts what the back end did for this ticket: the four requests that failed and
  // the one that worked all carried the same key, and money was taken once.
  const stub = (await page.locator('.ticket-stub').first().textContent()) ?? ''
  const ticket = stub.replace(/^ticket/i, '').trim() // the number printed on this payment's ticket
  const attempt = page
    .getByRole('list', { name: 'Your payment attempts' })
    .getByRole('listitem')
    .filter({ hasText: ticket })
  await expect(attempt).toHaveCount(1)
  await expect(attempt).toContainText('$10.00')
  await expect(attempt).toContainText('5 requests')
  await expect(attempt).toContainText('charged once')

  // The orders survive a reload, and there is one $10 order, not five.
  await page.goto('/orders')
  const rows = page.getByRole('table').getByRole('row')
  await expect(rows).toHaveCount(3) // header + 2 orders
  // (Both may share a timestamp, so don't rely on their order.)
  const ten = rows.filter({ hasText: '$10.00' })
  await expect(ten).toHaveCount(1)
  await expect(ten).toContainText('Paid')
})

test('signing out offers a new demo session', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Sign out' }).click()
  await page.getByRole('button', { name: 'Start a new demo session' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Checkout' })).toBeVisible()
})

test('the component library is at /storybook', async ({ page }) => {
  await page.goto('/storybook/')
  await expect(page).toHaveTitle(/Storybook/)
  await expect(page.getByRole('treegrid', { name: 'Stories' })).toContainText('Button')
  // The preview frame renders a story with the app's own styles.
  await expect(
    page.frameLocator('#storybook-preview-iframe').getByRole('button').first(),
  ).toBeVisible()
})
