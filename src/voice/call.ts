// Pure pieces of a voice call with Sylvie: turning her streamed text into speakable sentences,
// and the call's state machine. The browser speech APIs are wired up in useVoiceCall.ts.

/** Removes markdown and symbols that sound odd when read aloud. */
export function speakable(text: string): string {
  return text
    .replace(/\*\*|__|`/g, '')
    .replace(/(^|\s)\*(\S)/g, '$1$2')
    .replace(/(\S)\*(?=\s|$|[.,!?])/g, '$1')
    .replace(/^\s*(#+|[-*•]|\d+[.)])\s+/gm, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\/p\/[\w-]+/g, '')
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * Splits off the complete sentences at the start of `buffer` (ending in . ! ? or । followed by
 * a space, or at a line break) and returns them with the unfinished rest. Short pieces are kept
 * together with the next sentence so the voice doesn't pause after "Sure." or "₹1,299.".
 */
export function takeSentences(buffer: string, minLength = 24): { sentences: string[]; rest: string } {
  const sentences: string[] = []
  let start = 0
  let pending = ''
  const re = /([.!?।]+)(\s+)|\n+/g
  for (let m = re.exec(buffer); m; m = re.exec(buffer)) {
    const piece = buffer.slice(start, m.index + (m[1]?.length ?? 0)).trim()
    start = m.index + m[0].length
    if (!piece) continue
    pending = pending ? `${pending} ${piece}` : piece
    if (pending.length >= minLength) {
      sentences.push(pending)
      pending = ''
    }
  }
  const rest = buffer.slice(start)
  return { sentences, rest: pending ? `${pending} ${rest}` : rest }
}

// Said the moment Sylvie starts a lookup, so the customer hears something during the wait.
const FILLERS: [RegExp, string][] = [
  [/order|verify|payment|ticket|delivery/, 'One sec, let me check that for you.'],
  [/search|product|compare/, 'One moment, let me have a look.'],
  [/cancel|return|exchange|cart|reset/, 'Sure, let me set that up.'],
  [/confirm/, 'Okay, doing that now.'],
]

/** A short line to say while a tool runs (once per reply). */
export function fillerFor(tool: string): string {
  return FILLERS.find(([re]) => re.test(tool))?.[1] ?? 'One sec.'
}

export type Phase = 'starting' | 'listening' | 'thinking' | 'speaking' | 'ended'

export interface CallState {
  phase: Phase
  muted: boolean
  /** What the customer is saying right now (live caption). */
  interim: string
  /** Sentences handed to the voice and not yet finished. */
  queued: number
  /** Sylvie's whole reply has arrived. */
  replyDone: boolean
  /** Customer tapped to interrupt: the rest of this reply is not spoken. */
  silenced: boolean
  error: string | null
}

export type CallAction =
  | { type: 'start' }
  | { type: 'ready' }
  | { type: 'interim'; text: string }
  | { type: 'heard' }
  | { type: 'queued' }
  | { type: 'spoken' }
  | { type: 'replyDone' }
  | { type: 'interrupt' }
  | { type: 'mute'; muted: boolean }
  | { type: 'error'; message: string }
  | { type: 'end' }

export const initialCall: CallState = { phase: 'starting', muted: false, interim: '', queued: 0, replyDone: true, silenced: false, error: null }

/**
 * After speech or the reply finishes: back to listening once both are done. Finished speaking
 * but the reply is still coming (she said "one sec" during a lookup): thinking again.
 */
const settle = (s: CallState): CallState => {
  if ((s.phase === 'speaking' || s.phase === 'thinking') && s.replyDone && s.queued === 0) return { ...s, phase: 'listening', silenced: false }
  if (s.phase === 'speaking' && !s.replyDone && s.queued === 0) return { ...s, phase: 'thinking' }
  return s
}

export function callReducer(s: CallState, a: CallAction): CallState {
  if (a.type === 'start') return initialCall
  if (s.phase === 'ended') return s
  switch (a.type) {
    case 'ready':
      return { ...s, phase: 'listening', error: null }
    case 'interim':
      return s.phase === 'listening' ? { ...s, interim: a.text } : s
    case 'heard':
      // The customer finished a sentence: it's sent, and Sylvie starts thinking.
      return { ...s, phase: 'thinking', interim: '', replyDone: false, queued: 0, silenced: false, error: null }
    case 'queued':
      return s.silenced ? s : { ...s, phase: 'speaking', queued: s.queued + 1 }
    case 'spoken':
      return settle({ ...s, queued: Math.max(0, s.queued - 1) })
    case 'replyDone':
      return settle({ ...s, replyDone: true })
    case 'interrupt':
      // Stop talking and listen; whatever is still arriving of this reply stays on screen only.
      return s.phase === 'speaking' ? { ...s, phase: 'listening', queued: 0, silenced: true } : s
    case 'mute':
      return { ...s, muted: a.muted, interim: a.muted ? '' : s.interim }
    case 'error':
      return { ...s, error: a.message }
    case 'end':
      return { ...s, phase: 'ended', interim: '', queued: 0 }
  }
}
