import { describe, expect, it } from 'vitest'
import { adminOnline, ASKS_FOR_PERSON, liveState, REQUEST_MINUTES } from './live.ts'

const now = new Date('2026-12-11T12:00:00Z')
const ago = (min: number) => new Date(now.getTime() - min * 60_000)

describe('liveState', () => {
  it('is Sylvie by default', () => {
    expect(liveState({}, now)).toBe('sylvie')
  })
  it('waits after a request, until it lapses', () => {
    expect(liveState({ human_requested_at: ago(1) }, now)).toBe('waiting')
    expect(liveState({ human_requested_at: ago(REQUEST_MINUTES + 1) }, now)).toBe('sylvie')
  })
  it('is human once someone joins, whatever the request', () => {
    expect(liveState({ human_requested_at: ago(5), human_joined_at: ago(4) }, now)).toBe('human')
    expect(liveState({ human_joined_at: ago(60) }, now)).toBe('human') // joined without a request, never left
  })
  it('is Sylvie again after handing back', () => {
    expect(liveState({ human_requested_at: ago(10), human_joined_at: ago(8), human_left_at: ago(2) }, now)).toBe('sylvie')
  })
  it('a new request after a hand-back waits again; a new join after it is human again', () => {
    expect(liveState({ human_joined_at: ago(8), human_left_at: ago(6), human_requested_at: ago(1) }, now)).toBe('waiting')
    expect(liveState({ human_joined_at: ago(1), human_left_at: ago(6) }, now)).toBe('human')
  })
  it('accepts ISO strings from the database', () => {
    expect(liveState({ human_joined_at: ago(1).toISOString(), human_left_at: null }, now)).toBe('human')
  })
})

describe('adminOnline', () => {
  it('counts a recent heartbeat only', () => {
    expect(adminOnline(ago(1), now)).toBe(true)
    expect(adminOnline(ago(3), now)).toBe(false)
    expect(adminOnline(null, now)).toBe(false)
  })
})

describe('ASKS_FOR_PERSON', () => {
  it.each([
    'I want to talk to a person about it',
    'can I speak with a human please',
    'connect me to an agent',
    'is there a real person there?',
    'kisi insaan se baat karao',
    'customer care number?',
  ])('matches %s', (s) => expect(ASKS_FOR_PERSON.test(s)).toBe(true))
  it.each(['where is my order', 'gift for a person who likes books', 'human hair extensions'])('ignores %s', (s) => expect(ASKS_FOR_PERSON.test(s)).toBe(false))
})
