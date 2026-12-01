import axe from 'axe-core'

/**
 * Runs axe on a rendered element and returns the violations, formatted so a failing assertion says
 * which rule broke and where. Color contrast is off here because jsdom does no layout or painting;
 * the Playwright scans check it in a real browser.
 */
export async function axeViolations(el: Element = document.body): Promise<string[]> {
  const results = await axe.run(el, { rules: { 'color-contrast': { enabled: false } } })
  return results.violations.map(
    (v) => `${v.id}: ${v.help} (${v.nodes.map((n) => n.target.join(' ')).join(', ')})`,
  )
}
