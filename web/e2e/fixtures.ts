import AxeBuilder from '@axe-core/playwright'
import { test as base, expect, type Page } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { repoRoot } from './global-setup.ts'

/** A token for a brand-new user, signed with the gateway's JWT_SECRET (tokengen reads it too). */
export function mintToken(): string {
  return execFileSync('bin/tokengen', { cwd: repoRoot, encoding: 'utf8' }).trim()
}

/** Signs in through the sign-in page, the way a person would. */
export async function signIn(page: Page, token = mintToken()) {
  await page.goto('/signin')
  await page.getByLabel('Access token').fill(token)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByRole('heading', { name: 'Checkout', level: 1 })).toBeVisible()
}

/** Scans the page with axe (WCAG 2.1 AA rules, color contrast included) and expects no violations. */
export async function expectNoAxeViolations(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze()
  expect(
    results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(', ')}`),
  ).toEqual([])
}

export const test = base
export { expect }
