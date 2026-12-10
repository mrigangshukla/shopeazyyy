import { describe, expect, it } from 'vitest'
import type { ChatEvent } from '../../shared/chat.ts'
import { applyEvent, blocks, emptyReply, mergeProducts, readEvents, type ChatProduct } from './stream.ts'

const fold = (events: ChatEvent[]) => events.reduce(applyEvent, emptyReply())

describe('applyEvent', () => {
  it('builds text, shows a status while tools run, and finishes', () => {
    const r = fold([
      { type: 'tool', name: 'get_order' },
      { type: 'text', delta: 'It ' },
      { type: 'text', delta: 'shipped.' },
      { type: 'done', provider: 'gemini', model: 'm' },
    ])
    expect(r).toMatchObject({ text: 'It shipped.', status: null, done: true, tools: ['get_order'] })
    expect(fold([{ type: 'tool', name: 'search_products' }]).status).toBe('Searching products…')
  })
  it('drops only the text of the step that failed when another provider takes over', () => {
    const r = fold([
      { type: 'text', delta: 'Let me check. ' },
      { type: 'tool', name: 'get_order' },
      { type: 'text', delta: 'Your ord' },
      { type: 'reset' },
      { type: 'text', delta: 'It is out for delivery.' },
    ])
    expect(r.text).toBe('Let me check. It is out for delivery.')
  })
  it('keeps products, a pending action and a ticket', () => {
    const card = { id: 'P1', name: 'Mat', badges: [] } as never
    const r = fold([
      { type: 'products', items: [card] },
      { type: 'products', items: [card] },
      { type: 'action', id: 'A1', summary: 'Cancel it' },
      { type: 'done', provider: null, model: null, ticketId: 'T-1001' },
    ])
    expect(r.products).toHaveLength(1)
    expect(r.action).toEqual({ id: 'A1', summary: 'Cancel it' })
    expect(r.ticketId).toBe('T-1001')
  })
  it('records errors', () => {
    expect(fold([{ type: 'error', message: 'oops' }])).toMatchObject({ error: 'oops', done: true })
  })
})

describe('mergeProducts', () => {
  const card = (id: string, badges: ChatProduct['badges'] = []) => ({ id, name: id, badges }) as unknown as ChatProduct
  it('keeps earlier cards and badges, and moves a badge given again to the newer product', () => {
    const first = [card('A', ['best_pick']), card('B', ['for_you'])]
    const second = [card('C', ['best_pick']), card('A')]
    expect(mergeProducts(first, second).map((p) => [p.id, p.badges])).toEqual([
      ['A', []],
      ['B', ['for_you']],
      ['C', ['best_pick']],
    ])
  })
})

describe('readEvents', () => {
  it('parses lines split across chunks and skips broken ones', async () => {
    const enc = new TextEncoder()
    const body = new ReadableStream<Uint8Array>({
      start(c) {
        for (const part of ['{"type":"text","de', 'lta":"Hi"}\nnot json\n', '{"type":"done","provider":null,"model":null}']) c.enqueue(enc.encode(part))
        c.close()
      },
    })
    const seen: ChatEvent[] = []
    await readEvents(new Response(body), (e) => seen.push(e))
    expect(seen.map((e) => e.type)).toEqual(['text', 'done'])
  })
})

describe('blocks', () => {
  it('turns markdown-ish text into paragraphs, lists and bold spans', () => {
    expect(blocks('## Picks\nTop pick: **Fitora Mat**\n- one\n- two *great*\n\nBye')).toEqual([
      { kind: 'p', spans: [{ text: 'Picks', bold: false }] },
      { kind: 'p', spans: [{ text: 'Top pick: ', bold: false }, { text: 'Fitora Mat', bold: true }] },
      { kind: 'ul', items: [[{ text: 'one', bold: false }], [{ text: 'two great', bold: false }]] },
      { kind: 'p', spans: [{ text: 'Bye', bold: false }] },
    ])
  })
})
