// The shop's filters and the product page's tabs, signed out.
import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'

/** The a11y spec checks pages as they open; this checks what only shows after a click. */
async function noSeriousProblems(page: Page) {
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
  expect(violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => `${v.id}: ${v.nodes[0].target.join(' ')}`)).toEqual([])
}

test('phone: filters open as a sheet, apply, and Escape closes it', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 })
  await page.goto('/shop/mens')
  await page.getByRole('button', { name: /^Filters/ }).click()
  const sheet = page.getByRole('dialog', { name: 'Filters' })
  await expect(sheet).toBeVisible()
  await noSeriousProblems(page)
  const black = sheet.getByRole('button', { name: 'Black', exact: true })
  await black.click()
  await expect(black).toHaveAttribute('aria-pressed', 'true')
  await expect(page).toHaveURL(/colors?=Black/)
  await page.keyboard.press('Escape')
  await expect(sheet).toHaveCount(0)
})

test('pages: next goes to page 2', async ({ page }) => {
  await page.goto('/shop')
  await page.getByRole('button', { name: 'Next page' }).click()
  await expect(page).toHaveURL(/page=2/)
  await expect(page.getByRole('button', { name: 'Page 2', exact: true })).toHaveAttribute('aria-current', 'page')
})

test('product page: the rating opens Reviews, arrow keys move between tabs, similar products show', async ({ page }) => {
  // the best seller always has reviews; the throwaway test product may not
  const { items } = (await (await page.request.get('/api/catalog/products?sort=popular')).json()) as { items: { slug: string }[] }
  await page.goto(`/p/${items[0].slug}`)
  await expect(page.getByRole('tab', { name: 'Details' })).toHaveAttribute('aria-selected', 'true')
  await page.getByRole('button', { name: /\d+ reviews$/ }).click()
  await expect(page.getByRole('tab', { name: 'Reviews' })).toHaveAttribute('aria-selected', 'true')
  await expect(page.getByRole('tabpanel', { name: 'Reviews' })).toBeVisible()
  await noSeriousProblems(page)
  await page.keyboard.press('ArrowRight')
  await expect(page.getByRole('tab', { name: /^Delivery/ })).toBeFocused()
  await expect(page.getByRole('tabpanel', { name: /^Delivery/ }).getByLabel('Delivery PIN code')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'You might also like' })).toBeVisible()
})
