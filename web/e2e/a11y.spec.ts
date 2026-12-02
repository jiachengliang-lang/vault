import type { Page } from '@playwright/test'
import { expect, expectNoAxeViolations, mintToken, signIn, test } from './fixtures.ts'

// Page-level checks that need a real browser: contrast in the dark theme, and reflow. They don't
// depend on the device, so they run once, in the desktop project.
test.skip(({ isMobile }) => isMobile, 'desktop project only')

/** Signs in a fresh user who has one paid order, and returns every page worth checking. */
async function pagesWithData(page: Page) {
  const token = mintToken()
  const res = await page.request.post('/v1/checkout', {
    headers: { Authorization: `Bearer ${token}`, 'Idempotency-Key': crypto.randomUUID() },
    data: { amount_cents: 2500 },
  })
  expect(res.status()).toBe(201)
  const { order_id } = (await res.json()) as { order_id: string }
  await signIn(page, token)
  return [
    '/',
    '/orders',
    `/orders/${order_id}`,
    `/orders/${crypto.randomUUID()}`,
    '/profile',
    '/nope',
  ]
}

test('every page passes axe in the dark theme', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' }) // the theme defaults to following the system
  for (const path of await pagesWithData(page)) {
    await page.goto(path)
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await expect(page.getByText(/^Loading/)).toHaveCount(0)
    await test.step(path, () => expectNoAxeViolations(page))
  }
})

test('every page reflows at 320 px wide with no sideways scrolling', async ({ page }) => {
  // 320 CSS px is WCAG 1.4.10's reflow width: a 1280 px window at 400% zoom.
  await page.setViewportSize({ width: 320, height: 720 })
  await page.goto('/signin')
  const paths = ['/signin', ...(await pagesWithData(page))]
  for (const path of paths) {
    await page.goto(path)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await expect(page.getByText(/^Loading/)).toHaveCount(0)
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    )
    expect(overflow, `${path} scrolls sideways by ${overflow}px`).toBeLessThanOrEqual(0)
  }
})

test('the first Tab press reveals the skip link, and it moves focus to the main content', async ({
  page,
}) => {
  await signIn(page)
  await page.goto('/orders')
  // Wait for the page: pages load as separate chunks, and a Tab pressed before one arrives lands
  // on whatever is there yet.
  await expect(page.getByRole('heading', { level: 1, name: 'Orders' })).toBeVisible()
  await page.keyboard.press('Tab')
  const skip = page.getByRole('link', { name: 'Skip to main content' })
  await expect(skip).toBeFocused()
  await expect(skip).toBeInViewport()
  await page.keyboard.press('Enter')
  await expect(page.locator('main')).toBeFocused()
})

test('with reduced motion, nothing animates', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await signIn(page)
  const durations = await page.evaluate(() =>
    [...document.querySelectorAll('*')].flatMap((el) => {
      const s = getComputedStyle(el)
      return [s.transitionDuration, s.animationDuration]
        .flatMap((d) => d.split(','))
        .map((d) => parseFloat(d) * (d.trim().endsWith('ms') ? 1 : 1000))
    }),
  )
  expect(Math.max(...durations)).toBeLessThan(1)
})

interface Stop {
  name: string
  ring: boolean
  box: { top: number; bottom: number; left: number; right: number }
}

/** Tabs through the whole page once and records every stop: its name, focus ring and position. */
async function tabStops(page: Page): Promise<Stop[]> {
  await page.locator('body').focus()
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  const stops: Stop[] = []
  for (let i = 0; i < 60; i++) {
    await page.keyboard.press('Tab')
    const stop = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null
      if (!el || el === document.body) return null
      const s = getComputedStyle(el)
      const r = el.getBoundingClientRect()
      const label = el.id ? document.querySelector(`label[for="${el.id}"]`)?.textContent : null
      return {
        name: `${el.tagName.toLowerCase()} "${(label ?? el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 40)}"`,
        ring: s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 2,
        box: {
          top: r.top + scrollY,
          bottom: r.bottom + scrollY,
          left: r.left,
          right: r.right,
        },
      }
    })
    if (!stop || (stops.length > 0 && stop.name === stops[0]!.name)) break // wrapped around
    stops.push(stop)
  }
  return stops
}

test('on every page, each Tab stop shows a focus ring and follows reading order', async ({
  page,
}) => {
  const paths = await pagesWithData(page)
  for (const path of [...paths, 'signin']) {
    if (path === 'signin') {
      await page.evaluate(() => sessionStorage.clear())
      await page.goto('/signin')
    } else {
      await page.goto(path)
    }
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await expect(page.getByText(/^Loading/)).toHaveCount(0)
    const stops = await tabStops(page)
    console.log(`${path}: ${stops.map((s) => s.name).join(' → ')}`)

    expect(stops.length, `${path} has nothing to Tab to`).toBeGreaterThan(0)
    for (const s of stops) expect(s.ring, `${path}: no focus ring on ${s.name}`).toBe(true)
    // Reading order: never jump back up to an earlier row, or leftward within the same row.
    // The skip link is first by design and sits on top of the header, so start after it.
    for (let i = 2; i < stops.length; i++) {
      const [a, b] = [stops[i - 1]!.box, stops[i]!.box]
      const sameRow = b.top < a.bottom && b.bottom > a.top
      const backwards = sameRow ? b.right <= a.left : b.bottom <= a.top
      expect(backwards, `${path}: ${stops[i - 1]!.name} → ${stops[i]!.name} goes backwards`).toBe(
        false,
      )
    }
  }
})
