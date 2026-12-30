// axe-core on every main page, at desktop width and at 320 px (the mobile-320 project). Fails on
// serious and critical problems; minor and moderate ones are printed, not failed.
import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { readState } from './db.ts'

const { product } = readState()

async function check(page: Page, path: string) {
  await page.goto(path)
  await page.waitForLoadState('networkidle')
  await expect(page.locator('main, [role="main"]').first()).toBeVisible()
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
  const bad = violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')
  for (const v of violations.filter((v) => !bad.includes(v))) console.log(`  (${v.impact}) ${path}: ${v.id}, ${v.nodes.length}×`)
  expect(bad.map((v) => `${v.id} (${v.impact}): ${v.help}\n    ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join('\n    ')}`)).toEqual([])
}

const PUBLIC = ['/', '/shop', '/shop/womens', `/p/${product.slug}`, '/help', '/help/returns', '/signin', '/signup', '/forgot-password', '/privacy', '/tickets/lookup', '/no-such-page']
const SIGNED_IN = ['/account', '/orders', '/wishlist', '/tickets', '/cart', '/checkout', '/account/sylvie', '/sell']
const ADMIN = ['/admin', '/admin/live', '/admin/tickets', '/admin/customers', '/admin/analytics', '/admin/moderation', '/admin/providers', '/admin/settings']

for (const path of PUBLIC) test(`a11y ${path}`, ({ page }) => check(page, path))

test.describe('signed in', () => {
  test.use({ storageState: 'e2e/.auth/user.json' })
  for (const path of SIGNED_IN) test(`a11y ${path}`, ({ page }) => check(page, path))

  test('a11y chat panel open', async ({ page }) => {
    await page.goto('/')
    await page.getByRole('button', { name: 'Ask Sylvie', exact: true }).last().click()
    await expect(page.getByRole('dialog', { name: 'Chat with Sylvie' })).toBeVisible()
    const { violations } = await new AxeBuilder({ page }).include('[aria-label="Chat with Sylvie"]').analyze()
    expect(violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => `${v.id}: ${v.help}`)).toEqual([])
  })
})

test.describe('admin', () => {
  test.use({ storageState: 'e2e/.auth/admin.json' })
  for (const path of ADMIN) test(`a11y ${path}`, ({ page }) => check(page, path))
})
