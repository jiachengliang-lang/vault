import type { Page } from '@playwright/test'
import { expect, expectNoAxeViolations, mintToken, signIn, test } from './fixtures.ts'

async function pay(page: Page, dollars: string) {
  await page.getByLabel('Amount (USD)').fill(dollars)
  await page.getByRole('button', { name: 'Pay' }).click()
}

test('checkout $25, then find the order in history and on its detail page', async ({ page }) => {
  await signIn(page)
  await expectNoAxeViolations(page)
  await pay(page, '25')

  await expect(page.getByRole('heading', { name: 'Payment complete' })).toBeVisible()
  await expect(page.getByText('$25.00')).toBeVisible()
  await expectNoAxeViolations(page)
  const orderId = (await page.getByRole('link', { name: /^[0-9a-f-]{36}$/ }).textContent())!

  await page.goto('/orders')
  const firstRow = page.getByRole('table').getByRole('row').nth(1)
  await expect(firstRow).toContainText('$25.00')
  await expect(firstRow).toContainText('Paid')
  await expectNoAxeViolations(page)

  await firstRow.getByRole('link').click()
  await expect(page).toHaveURL(`/orders/${orderId}`)
  await expect(page.getByText('Paid', { exact: true })).toBeVisible()
  await expect(page.getByText(orderId)).toBeVisible()
  await expectNoAxeViolations(page)
})

test('a $20,000 checkout is declined and charges nothing', async ({ page }) => {
  await signIn(page)
  await pay(page, '20000')
  await expect(page.getByRole('heading', { name: 'Payment declined' })).toBeVisible()
  await expect(page.getByText('nothing was charged')).toBeVisible()
  await expectNoAxeViolations(page)
})

test('a saved profile survives a reload', async ({ page }) => {
  await signIn(page)
  await page.goto('/profile')
  const email = `e2e-${Date.now()}@example.com`
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Address').fill('2600 Bancroft Way, Berkeley, CA')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText('Saved.')).toBeVisible()
  await expectNoAxeViolations(page)

  await page.reload()
  await expect(page.getByLabel('Email')).toHaveValue(email)
  await expect(page.getByLabel('Address')).toHaveValue('2600 Bancroft Way, Berkeley, CA')
})

test('deleting the account signs out with a confirmation', async ({ page }) => {
  await signIn(page)
  await page.goto('/profile')
  await page.getByLabel('Email').fill('delete-me@example.com')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText('Saved.')).toBeVisible()

  await page.getByRole('button', { name: 'Delete account' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible()
  await expectNoAxeViolations(page)
  await dialog.getByLabel('Type DELETE to confirm').fill('DELETE')
  await dialog.getByRole('button', { name: 'Delete account' }).click()

  await expect(page).toHaveURL('/signin')
  await expect(page.getByText('Your account was deleted')).toBeVisible()
  await expectNoAxeViolations(page)
})

/** Presses Tab until the element with this accessible name has focus. Fails after 40 presses. */
async function tabTo(page: Page, name: string | RegExp) {
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press('Tab')
    const focused = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null
      if (!el) return ''
      const label = el.id ? document.querySelector(`label[for="${el.id}"]`)?.textContent : null
      return (label ?? el.getAttribute('aria-label') ?? el.textContent ?? '').trim()
    })
    if (typeof name === 'string' ? focused === name : name.test(focused)) return
  }
  throw new Error(`Tab never reached ${String(name)}`)
}

test('the checkout journey works with the keyboard alone', async ({ page }) => {
  await page.goto('/signin')
  // Wait for the page: its code loads separately, and Tab pressed before it arrives goes nowhere.
  await expect(page.getByRole('heading', { level: 1, name: 'Sign in' })).toBeVisible()
  await tabTo(page, 'Access token')
  await page.keyboard.type(mintToken())
  await tabTo(page, 'Sign in') // the token field is a textarea, where Enter is a newline
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { name: 'Checkout', level: 1 })).toBeVisible()

  await tabTo(page, 'Amount (USD)')
  await page.keyboard.type('25')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { name: 'Payment complete' })).toBeVisible()

  await tabTo(page, /^[0-9a-f-]{36}$/) // the new order's link
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(/\/orders\/[0-9a-f-]{36}$/)
  await expect(page.getByText('Paid', { exact: true })).toBeVisible()
})
