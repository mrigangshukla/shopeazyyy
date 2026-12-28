// The main journeys, as a signed-in throwaway shopper on the dev database (see setup.ts). Sylvie's
// own answers are tested by the evals; here the chat gets a canned reply.
import { expect, test } from '@playwright/test'
import { readState } from './db.ts'

const { product } = readState()

test.describe('signed in', () => {
  test.use({ storageState: 'e2e/.auth/user.json' })

  test('browse, cart, a declined payment, then a paid order', async ({ page }) => {
    await page.goto('/shop')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()

    await page.goto(`/p/${product.slug}`)
    await expect(page.getByRole('heading', { level: 1, name: product.name })).toBeVisible()
    await page.getByRole('button', { name: 'Add to cart' }).click()

    const cart = page.getByRole('dialog', { name: 'Your cart' })
    await expect(cart.getByText(product.name)).toBeVisible()
    // through the full cart page, which can change the quantity too
    await cart.getByRole('link', { name: 'View full cart' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Your cart' })).toBeVisible()
    const items = page.getByRole('region', { name: 'Items' })
    await items.getByRole('button', { name: `One more ${product.name}` }).click()
    await expect(items.getByRole('group', { name: `Quantity of ${product.name}` })).toContainText('2')
    await items.getByRole('button', { name: `One fewer ${product.name}` }).click()
    await expect(items.getByRole('group', { name: `Quantity of ${product.name}` })).toContainText('1')
    await page.getByRole('link', { name: 'Go to checkout' }).click()

    await expect(page.getByRole('heading', { name: 'Checkout' })).toBeVisible()
    await expect(page.getByRole('radiogroup', { name: 'Delivery address' }).getByText('12 Test Lane')).toBeVisible()
    await page.getByRole('button', { name: /Proceed to pay/ }).click()

    // the bank says no: back to checkout with the reason, and the hold is released
    await expect(page.getByRole('heading', { name: 'Payment' })).toBeVisible()
    await page.getByLabel('Bank declines the payment').check()
    await page.getByRole('button', { name: /^Pay ₹/ }).click()
    await expect(page.getByRole('heading', { name: 'Checkout' })).toBeVisible()
    await expect(page.getByRole('alert')).toBeVisible()

    // second try goes through
    await page.getByRole('button', { name: /Proceed to pay/ }).click()
    await page.getByRole('button', { name: /^Pay ₹/ }).click()
    await expect(page.getByRole('heading', { name: 'Your order is confirmed.' })).toBeVisible()
    await expect(page.getByText(product.name)).toBeVisible()

    await page.goto('/orders')
    await expect(page.getByText(product.name).first()).toBeVisible()
  })

  test('wishlist: save from the product page, see it, remove it', async ({ page }) => {
    await page.goto(`/p/${product.slug}`)
    await page.getByRole('button', { name: `Save ${product.name} to your wishlist` }).first().click()
    await expect(page.getByRole('button', { name: `Remove ${product.name} from your wishlist` }).first()).toBeVisible()

    await page.goto('/wishlist')
    await expect(page.getByRole('heading', { name: 'My wishlist' })).toBeVisible()
    await expect(page.getByText(product.name).first()).toBeVisible()
    await page.getByRole('button', { name: `Remove ${product.name} from your wishlist` }).first().click()
    await expect(page.getByText(product.name)).toHaveCount(0)
  })

  test('chat shows a streamed reply and its Help Center links (canned reply)', async ({ page }) => {
    await page.route('**/api/chat', async (route) => {
      if (route.request().method() !== 'POST') return route.continue()
      const events = [
        { type: 'start', conversationId: 'CVE2E' },
        { type: 'tool', name: 'search_help' },
        { type: 'help', articles: [{ slug: 'returns', title: 'Returns' }] },
        { type: 'text', delta: 'You can return most items within 7 days. ' },
        { type: 'text', delta: 'The courier picks them up.' },
        { type: 'done', provider: 'test', model: 'canned' },
      ]
      await route.fulfill({ status: 200, contentType: 'application/x-ndjson', body: events.map((e) => JSON.stringify(e)).join('\n') + '\n' })
    })
    await page.goto('/')
    await page.getByRole('button', { name: 'Ask Sylvie', exact: true }).last().click()
    const chat = page.getByRole('dialog', { name: 'Chat with Sylvie' })
    await chat.getByRole('textbox').fill('How do returns work?')
    await chat.getByRole('button', { name: 'Send' }).click()
    await expect(chat.getByText('You can return most items within 7 days. The courier picks them up.')).toBeVisible()
    await chat.getByRole('link', { name: 'Returns' }).click()
    await expect(page).toHaveURL(/\/help\/returns$/)
  })

  test('a message sent before the saved chat has loaded stays on screen', async ({ page }) => {
    let release = () => {}
    const held = new Promise<void>((r) => { release = r })
    await page.route(/\/api\/chat(\?|$)/, async (route) => {
      if (route.request().method() === 'POST') {
        const events = [{ type: 'start', conversationId: 'CVE2E' }, { type: 'text', delta: 'Happy to help.' }, { type: 'done', provider: 'test', model: 'canned' }]
        return route.fulfill({ status: 200, contentType: 'application/x-ndjson', body: events.map((e) => JSON.stringify(e)).join('\n') + '\n' })
      }
      await held
      await route.continue()
    })
    await page.goto('/')
    await page.getByRole('button', { name: 'Ask Sylvie', exact: true }).last().click()
    const chat = page.getByRole('dialog', { name: 'Chat with Sylvie' })
    await chat.getByRole('textbox').fill('Hello there')
    await chat.getByRole('button', { name: 'Send' }).click()
    await expect(chat.getByText('Happy to help.')).toBeVisible()
    const loaded = page.waitForResponse((r) => /\/api\/chat(\?|$)/.test(r.url()) && r.request().method() === 'GET')
    release()
    await (await loaded).finished()
    await page.waitForTimeout(300)
    await expect(chat.getByText('Hello there')).toBeVisible()
    await expect(chat.getByText('Happy to help.')).toBeVisible()
  })
})

test('sign in with a demo account', async ({ page }) => {
  await page.goto('/signin')
  await page.getByRole('button', { name: /^Rahul/ }).click()
  await expect(page).toHaveURL(/\/$/)
  await expect(page.getByRole('banner').getByRole('link', { name: /Rahul/ })).toBeVisible()
})

test('a signed-out shopper is asked to sign in before checkout', async ({ page }) => {
  await page.goto('/checkout')
  await expect(page).toHaveURL(/\/signin/)
})

test('Help Center: search, then read an article', async ({ page }) => {
  await page.goto('/help')
  await page.getByRole('searchbox').fill('paisa kat gaya')
  await page.getByRole('link', { name: /Failed payments/ }).first().click()
  await expect(page.getByRole('heading', { level: 1, name: 'Failed payments' })).toBeVisible()
  await expect(page.getByText('{{')).toHaveCount(0)
})

test.describe('admin', () => {
  test.use({ storageState: 'e2e/.auth/admin.json' })

  test('the admin pages open with a session', async ({ page }) => {
    await page.goto('/admin')
    await expect(page.getByRole('link', { name: 'Analytics' })).toBeVisible()
    await page.goto('/admin/analytics')
    await expect(page.getByRole('heading', { name: 'Analytics' })).toBeVisible()
    await page.goto('/admin/tickets')
    await expect(page.getByRole('heading', { name: 'Tickets' })).toBeVisible()
  })
})
