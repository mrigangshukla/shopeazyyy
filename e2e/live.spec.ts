// Live human takeover with two browsers: the test shopper in the chat, and an admin on the Live tab.
// No AI is called: the chat already exists (setup.ts), and while the team has it Sylvie stays quiet.
import { expect, test } from '@playwright/test'
import { E2E_CHAT } from './db.ts'

test('a team member joins a chat, replies, and hands back to Sylvie', async ({ browser }) => {
  const admin = await (await browser.newContext({ storageState: 'e2e/.auth/admin.json' })).newPage()
  const shopper = await (await browser.newContext({ storageState: 'e2e/.auth/user.json' })).newPage()

  // the admin page is open (its heartbeat makes "Talk to a person" reach someone)
  await admin.goto(`/admin/live/${E2E_CHAT}`)
  // the transcript (the list beside it shows the last message too)
  const transcript = admin.locator('[aria-live="polite"]')
  await expect(transcript.getByText('My earbuds crackle in the left ear.')).toBeVisible()

  await shopper.goto('/')
  await shopper.getByRole('button', { name: 'Ask Sylvie', exact: true }).last().click()
  const chat = shopper.getByRole('dialog', { name: 'Chat with Sylvie' })
  await expect(chat.getByText('My earbuds crackle in the left ear.')).toBeVisible()
  await chat.getByRole('button', { name: 'Talk to a person' }).click()
  await expect(chat.getByText("I've asked the team.", { exact: false })).toBeVisible()
  await expect(chat.getByRole('status').filter({ hasText: 'Waiting for a team member' })).toBeVisible()

  // the admin sees the request, joins and writes
  await expect(admin.getByText('wants a person').first()).toBeVisible()
  await admin.getByRole('button', { name: 'Join and take over' }).click()
  await admin.getByLabel('Reply to the customer').fill('Hi, this is Riya from ShopEazyyy. Which order is it?')
  await admin.getByRole('button', { name: 'Send' }).click()

  // the shopper gets both, and their answer goes to the team, not to Sylvie
  await expect(chat.getByText('A ShopEazyyy team member joined the chat.')).toBeVisible()
  await expect(chat.getByText('Hi, this is Riya from ShopEazyyy. Which order is it?')).toBeVisible()
  await expect(chat.getByRole('status').filter({ hasText: 'chatting with a person' })).toBeVisible()
  await chat.getByLabel('Message Sylvie').fill('The one from last week.')
  await chat.getByRole('button', { name: 'Send' }).click()
  await expect(transcript.getByText('The one from last week.')).toBeVisible()
  await expect(chat.locator('[data-role="customer"]').last()).toContainText('The one from last week.')

  // hand back
  await admin.getByRole('button', { name: 'Hand back to Sylvie' }).click()
  await expect(chat.getByText("You're back with me, Sylvie.", { exact: false })).toBeVisible()
  await expect(chat.getByRole('button', { name: 'Talk to a person' })).toBeVisible()
})
