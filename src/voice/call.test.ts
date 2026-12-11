import { describe, expect, it } from 'vitest'
import { callReducer, fillerFor, initialCall, speakable, takeSentences, type CallAction, type CallState } from './call.ts'

const run = (actions: CallAction[], from: CallState = initialCall) => actions.reduce(callReducer, from)

describe('takeSentences', () => {
  it('returns finished sentences and keeps the unfinished rest', () => {
    expect(takeSentences('Your order has shipped today. It should arrive by Fri')).toEqual({
      sentences: ['Your order has shipped today.'],
      rest: 'It should arrive by Fri',
    })
  })
  it('keeps short pieces together and splits at line breaks', () => {
    expect(takeSentences('Sure! The Fitora mat costs ₹699 and is 44% off.\nWant it in blue? ')).toEqual({
      sentences: ['Sure! The Fitora mat costs ₹699 and is 44% off.'],
      rest: 'Want it in blue? ', // short: held until more arrives or the reply ends
    })
    expect(takeSentences('Line one is long enough to say.\nAnd so is line two here.\n').sentences).toEqual(['Line one is long enough to say.', 'And so is line two here.'])
    expect(takeSentences('Okay. ')).toEqual({ sentences: [], rest: 'Okay. ' })
  })
  it("doesn't split prices or decimals", () => {
    expect(takeSentences('It is rated 4.5 stars by buyers. ').sentences).toEqual(['It is rated 4.5 stars by buyers.'])
  })
})

describe('speakable', () => {
  it('strips markdown, lists, links and emojis', () => {
    expect(speakable('**Best pick:** the *Fitora* mat 🎉\n- in blue\n- [see it](/p/fitora-mat)')).toBe('Best pick: the Fitora mat in blue see it')
  })
})

describe('fillerFor', () => {
  it('picks a line that fits the lookup', () => {
    expect(fillerFor('get_order')).toBe('One sec, let me check that for you.')
    expect(fillerFor('search_products')).toBe('One moment, let me have a look.')
    expect(fillerFor('cancel_items')).toBe('Sure, let me set that up.')
    expect(fillerFor('confirm_action')).toBe('Okay, doing that now.')
    expect(fillerFor('something_new')).toBe('One sec.')
  })
})

describe('callReducer', () => {
  it('goes listening → thinking → speaking → listening', () => {
    let s = run([{ type: 'ready' }, { type: 'interim', text: 'where is my' }])
    expect(s).toMatchObject({ phase: 'listening', interim: 'where is my' })
    s = run([{ type: 'heard' }, { type: 'queued' }, { type: 'queued' }], s)
    expect(s).toMatchObject({ phase: 'speaking', queued: 2, interim: '' })
    s = run([{ type: 'spoken' }, { type: 'replyDone' }], s)
    expect(s.phase).toBe('speaking') // one sentence still being spoken
    expect(run([{ type: 'spoken' }], s).phase).toBe('listening')
  })
  it('waits for the whole reply before listening again, thinking while a lookup runs', () => {
    const s = run([{ type: 'ready' }, { type: 'heard' }, { type: 'queued' }, { type: 'spoken' }])
    expect(s.phase).toBe('thinking') // said "one sec", the answer is still coming
    expect(run([{ type: 'queued' }], s).phase).toBe('speaking')
    expect(run([{ type: 'replyDone' }], s).phase).toBe('listening')
  })
  it('listens again after a reply with nothing to say', () => {
    expect(run([{ type: 'ready' }, { type: 'heard' }, { type: 'replyDone' }]).phase).toBe('listening')
  })
  it('stops talking when interrupted and ignores the rest of that reply', () => {
    const s = run([{ type: 'ready' }, { type: 'heard' }, { type: 'queued' }, { type: 'interrupt' }, { type: 'queued' }])
    expect(s).toMatchObject({ phase: 'listening', silenced: true, queued: 0 })
    expect(run([{ type: 'heard' }, { type: 'queued' }], s)).toMatchObject({ phase: 'speaking', silenced: false })
  })
  it('ignores everything after the call ends', () => {
    const s = run([{ type: 'ready' }, { type: 'end' }, { type: 'heard' }])
    expect(s.phase).toBe('ended')
    expect(run([{ type: 'start' }], s)).toEqual(initialCall)
  })
})
