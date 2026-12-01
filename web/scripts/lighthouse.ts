// Lighthouse on every page of a production build, signed in. Start the services and run
// `npm run build && npm run preview` first, then: npm run lighthouse
//
// Pages behind sign-in need a session in the tab, so this uses a Lighthouse user flow: one browser
// tab signs in through the real sign-in page, then each page is audited as a fresh navigation with
// the tab's storage kept. Reports go to lighthouse/ (HTML for each run, summary.json for the scores).
import { chromium } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { startFlow } from 'lighthouse'
import desktopConfig from 'lighthouse/core/config/desktop-config.js'
import puppeteer from 'puppeteer-core'

const base = process.env.BASE_URL ?? 'http://localhost:4173'
const repoRoot = new URL('../..', import.meta.url).pathname
const token = execFileSync('go', ['run', './cmd/tokengen'], {
  cwd: repoRoot,
  encoding: 'utf8',
}).trim()
const categories = ['performance', 'accessibility', 'best-practices']

// One paid order, so the history and detail pages have content.
const res = await fetch(`${base}/v1/checkout`, {
  method: 'POST',
  headers: {
    Authorization: `Bearer ${token}`,
    'Idempotency-Key': crypto.randomUUID(),
    'Content-Type': 'application/json',
  },
  body: JSON.stringify({ amount_cents: 2500 }),
})
if (res.status !== 201) throw new Error(`checkout for test data: ${res.status}`)
const { order_id } = (await res.json()) as { order_id: string }

const pages = [
  ['Sign in', '/signin'],
  ['Checkout', '/'],
  ['Orders', '/orders'],
  ['Order detail', `/orders/${order_id}`],
  ['Profile', '/profile'],
] as const

const browser = await puppeteer.launch({
  executablePath: chromium.executablePath(),
  headless: true,
})
const summary: Record<string, Record<string, Record<string, number>>> = {}
mkdirSync('lighthouse', { recursive: true })

for (const [formFactor, config] of [
  ['mobile', undefined],
  ['desktop', desktopConfig],
] as const) {
  const page = await browser.newPage()
  const flow = await startFlow(page, {
    config,
    flags: { onlyCategories: categories, disableStorageReset: true },
  })
  summary[formFactor] = {}
  for (const [name, path] of pages) {
    if (path === '/') {
      // Sign in through the page itself, after auditing it signed out.
      await page.type('textarea', token)
      await page.click('button[type=submit]')
      await page.waitForSelector('h1 ::-p-text(Checkout)', { timeout: 5000 }).catch(async (e) => {
        console.error(await page.evaluate(() => document.body.innerText.slice(0, 600)))
        throw e
      })
    }
    await flow.navigate(`${base}${path}`, { name })
    await page.waitForSelector('h1')
  }
  const result = await flow.createFlowResult()
  for (const step of result.steps) {
    summary[formFactor]![step.name] = Object.fromEntries(
      categories.map((c) => [c, Math.round((step.lhr.categories[c]?.score ?? 0) * 100)]),
    )
  }
  writeFileSync(`lighthouse/${formFactor}.html`, await flow.generateReport())
  await page.close()
}
await browser.close()

writeFileSync('lighthouse/summary.json', JSON.stringify(summary, null, 2) + '\n')
for (const [formFactor, rows] of Object.entries(summary)) {
  console.log(`\n${formFactor}`)
  console.table(rows)
}
