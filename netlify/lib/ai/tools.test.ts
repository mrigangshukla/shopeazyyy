import { describe, expect, it } from 'vitest'
import { confirmBlocker } from './actions.ts'
import { describeCustomer, toModelHistory, withLanguageHint, type StoredMessage } from './context.ts'
import { alternatives, wordWeight, loadOrder, normaliseOrderId, runTool, searchWords, toolSpecs, type ToolContext } from './tools.ts'
import type { UserRow } from '../session.ts'

// A context whose database must never be touched: any query fails the test.
const noDb = (() => { throw new Error('database should not be queried') }) as unknown as ToolContext['sql']
const guest = (verified: string[] = []): ToolContext => ({
  sql: noDb, user: null, persona: null, turnId: 5, ipHash: 'x', emit: () => {},
  conversation: { id: 'CV1', verifiedOrders: verified },
})
const call = (name: string, args: unknown) => ({ id: 'c', type: 'function' as const, function: { name, arguments: JSON.stringify(args) } })

describe('identity', () => {
  it("won't open an order a guest hasn't verified, without even looking it up", async () => {
    await expect(loadOrder(guest(), 'SEZ-200003')).rejects.toThrow(/verify_order/)
    expect(JSON.parse(await runTool(guest(), call('get_order', { order_id: 'SEZ-200003' })))).toHaveProperty('error')
    expect(JSON.parse(await runTool(guest(), call('cancel_items', { order_id: 'SEZ-200003' })))).toHaveProperty('error')
  })
  it('normalises order IDs people type', () => {
    expect(normaliseOrderId(' sez200003 ')).toBe('SEZ-200003')
    expect(normaliseOrderId('SEZ-200003')).toBe('SEZ-200003')
  })
  it('offers guests verify_order but not cart or payments, and signed-in customers the reverse', () => {
    const names = (u: UserRow | null) => toolSpecs({ user: u }).map((t) => t.function.name)
    expect(names(null)).toContain('verify_order')
    expect(names(null)).not.toContain('add_to_cart')
    expect(names(null)).not.toContain('payment_issues')
    const signedIn = names({ id: 'U1' } as UserRow)
    expect(signedIn).toContain('add_to_cart')
    expect(names(null)).not.toContain('add_to_wishlist')
    expect(names(null)).not.toContain('get_wishlist')
    expect(signedIn).toEqual(expect.arrayContaining(['add_to_wishlist', 'get_wishlist']))
    expect(signedIn).not.toContain('verify_order')
  })
  it("refuses tools the customer can't use, and bad arguments, before running anything", async () => {
    expect(JSON.parse(await runTool(guest(), call('add_to_cart', { variant_id: 'V1' }))).error).toMatch(/No tool/)
    expect(JSON.parse(await runTool(guest(), call('get_order', { order_id: 1 }))).error).toMatch(/Invalid arguments/)
    expect(JSON.parse(await runTool(guest(), { id: 'c', type: 'function', function: { name: 'get_order', arguments: '{oops' } })).error).toMatch(/not valid JSON/)
  })
  it('gives providers plain JSON schemas', () => {
    for (const t of toolSpecs({ user: null })) {
      expect(JSON.stringify(t.function.parameters)).not.toMatch(/\$schema|additionalProperties/)
      expect(t.function.parameters.type).toBe('object')
    }
  })
})

describe('confirmBlocker (confirm before acting)', () => {
  const now = new Date('2026-12-10T10:00:00Z')
  const action = { turn_id: 4, status: 'proposed', created_at: '2026-12-10T09:59:00Z' }
  it('allows a proposal from an earlier turn', () => {
    expect(confirmBlocker(action, 5, now)).toBeNull()
  })
  it('refuses to run in the same turn that proposed it (the customer has not answered)', () => {
    expect(confirmBlocker(action, 4, now)).toMatch(/not answered/)
  })
  it('refuses actions already done and stale proposals', () => {
    expect(confirmBlocker({ ...action, status: 'done' }, 5, now)).toMatch(/already done/)
    expect(confirmBlocker({ ...action, created_at: '2026-12-10T09:00:00Z' }, 5, now)).toMatch(/expired/)
  })
})

describe('search fallbacks', () => {
  it('treats earbuds, earphones and headphones as the same kind of thing', () => {
    expect(alternatives(searchWords('earbuds')[0])).toContain('neckband')
    expect(alternatives(searchWords('headphones')[0])).toContain('earbud')
    expect(alternatives('wireless')).toEqual(['wireless'])
  })
  it('counts product words double when ranking partial matches', () => {
    expect(wordWeight('earbud')).toBe(2)
    expect(wordWeight('sho')).toBe(2)
    expect(wordWeight('wireles')).toBe(1)
    expect(alternatives('sho')).not.toContain('footwear') // a category name would match every shoe
  })
  it('ignores Hinglish filler words', () => {
    expect(searchWords('achhe wireless earbuds dikhao')).toEqual(['wireles', 'earbud'])
  })
})

describe('searchWords', () => {
  it('drops filler words and matches singular and plural', () => {
    expect(searchWords('Show me some good running shoes for men!')).toEqual(['running', 'sho', 'men'])
    expect(searchWords('mujhe ek dresses chahiye')).toEqual(['ek', 'dress'])
  })
})

describe('withLanguageHint', () => {
  it('tells the model the language of the latest customer message only', () => {
    const h = withLanguageHint([
      { role: 'user', content: 'mera order kahan hai' },
      { role: 'assistant', content: 'Aapka order kal aayega.' },
      { role: 'user', content: 'Any update on my ticket?' },
    ])
    expect(h[0].content).toBe('mera order kahan hai')
    expect(h[2].content).toBe('Any update on my ticket?\n\n[Reply in English.]')
  })
})

describe('toModelHistory', () => {
  const rows: StoredMessage[] = [
    { role: 'tool', content: '{}', tool_calls: null, tool_call_id: 'old' },
    { role: 'customer', content: 'hi', tool_calls: null, tool_call_id: null },
    { role: 'sylvie', content: '', tool_calls: [{ id: 't1', type: 'function', function: { name: 'list_orders', arguments: '{}' } }], tool_call_id: null },
    { role: 'tool', content: '{"orders":[]}', tool_calls: null, tool_call_id: 't1' },
    { role: 'sylvie', content: 'No orders yet!', tool_calls: null, tool_call_id: null },
  ]
  it('starts at a customer message and keeps tool calls paired with results', () => {
    const h = toModelHistory(rows)
    expect(h.map((m) => m.role)).toEqual(['user', 'assistant', 'tool', 'assistant'])
    expect(h[1]).toMatchObject({ content: null, tool_calls: [{ id: 't1' }] })
  })
})

describe('describeCustomer', () => {
  it('tells Sylvie a guest must verify orders', () => {
    expect(describeCustomer({ name: null, signedIn: false, verifiedOrders: [], persona: null, recent: [], openTickets: [], walletBalance: null })).toMatch(/not signed in/)
  })
  it('summarises the profile and recent conversations', () => {
    const text = describeCustomer({
      name: 'Priya Sharma', signedIn: true, verifiedOrders: [], walletBalance: 250,
      persona: {
        shopping: { sizes: { clothing: 'M' }, favourite_colors: ['Black'], favourite_categories: ['womens'], favourite_brands: ['Urbano'], usual_budget: 1500, style_notes: [], gifting: false },
        communication: { language: 'hinglish', reply_length: 'short', preferred_channel: 'chat' },
        support: { past_issues: [], satisfaction: 'neutral', frustration_flags: ['Gets frustrated by late deliveries'] },
      },
      recent: [{ when: '2 Dec 2026', channel: 'chat', summary: 'Asked about a late delivery' }],
      openTickets: [{ id: 'T-1001', subject: 'Late order', status: 'open' }],
    })
    expect(text).toContain('signed in as Priya')
    expect(text).toContain('sizes clothing M')
    expect(text).toContain('Often writes in Hinglish (reply in the language of their latest message, not this). Likes short replies.')
    expect(text).toContain('late deliveries')
    expect(text).toContain('Asked about a late delivery')
    expect(text).toContain('T-1001')
    expect(text).toContain('₹250')
  })
})
