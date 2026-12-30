// Live human takeover: who answers a conversation right now, worked out from three times on it.
//   sylvie   the default
//   waiting  the customer asked for a person in the last REQUEST_MINUTES; Sylvie still answers meanwhile
//   human    a team member joined and hasn't handed back: Sylvie stays quiet
// Netlify Functions can't hold a socket open, so "live" is short polling, and only while needed.

export type LiveState = 'sylvie' | 'waiting' | 'human'

/** A request for a person lapses after this long without anyone joining. */
export const REQUEST_MINUTES = 15
/** /admin counts as open if it sent a heartbeat this recently. */
export const PRESENCE_MINUTES = 2
/** How often the admin page says it's open. */
export const HEARTBEAT_MS = 60_000
/** How often an open chat (customer or admin side) checks for new messages while a person is involved. */
export const LIVE_POLL_MS = 3_000
/** The admin Live tab lists conversations active this recently. */
export const LIVE_WINDOW_MINUTES = 15

type When = Date | string | null | undefined
export interface LiveTimes {
  human_requested_at?: When
  human_joined_at?: When
  human_left_at?: When
}

const ms = (w: When) => (w ? new Date(w).getTime() : null)

export function liveState(t: LiveTimes, now: Date = new Date()): LiveState {
  const asked = ms(t.human_requested_at)
  const joined = ms(t.human_joined_at)
  const left = ms(t.human_left_at)
  if (joined !== null && (left === null || left < joined)) return 'human'
  if (asked !== null && (joined === null || asked > joined) && (left === null || asked > left) && now.getTime() - asked < REQUEST_MINUTES * 60_000) return 'waiting'
  return 'sylvie'
}

export const adminOnline = (lastSeen: When, now: Date = new Date()): boolean => {
  const t = ms(lastSeen)
  return t !== null && now.getTime() - t < PRESENCE_MINUTES * 60_000
}

/** What the customer sees, and what is stored, when the chat changes hands. */
export const LIVE_TEXT = {
  waiting: "I've asked the team. A person will join this chat shortly; until then I'm still here.",
  offline: "Nobody from the team is online right now. I can raise a ticket for you instead, and they'll reply in My tickets.",
  joined: 'A ShopEazyyy team member joined the chat.',
  handedBack: "You're back with me, Sylvie. Anything else I can help with?",
} as const

/** The customer is asking for a human (English or Hinglish): the chat then highlights "Talk to a person". */
export const ASKS_FOR_PERSON = /\b(talk|speak|chat|connect)\w*\s+(me\s+)?(to|with)\s+(a|an|some|your)?\s*(real\s+)?(person|human|agent|executive|someone|team|support)|\b(real|actual)\s+(person|human)|\bhuman\s+(agent|support)|\bcustomer\s+care\b|\b(insaan|aadmi|banda)\s+se\b/i
