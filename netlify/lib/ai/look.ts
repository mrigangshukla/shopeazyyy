// Photo search, step one: a vision model (Gemini only; the other providers' models in the chain
// can't see images) says what the photo shows. Sylvie then gets that description instead of the
// photo, so any model in the chain can do the search, and the photo is never stored.
import { LOOK_INSTRUCTIONS, parseLook, type Look } from '../../../shared/photo.ts'
import { callModel as realCall, type CallModel } from './client.ts'
import type { ChainEntry, ProviderId } from './providers.ts'
import { modelKey } from './quota.ts'

export interface LookInput {
  chain: ChainEntry[]
  /** A data: URL (JPEG, PNG or WebP), already shrunk by the browser. */
  photo: string
  coolingUntil?: Map<string, number>
  simulateDown?: ProviderId[]
  call?: CallModel
  now?: () => number
}

/** What the photo shows, or null if no vision model could look (all out of quota, errors). */
export async function lookAtPhoto(input: LookInput): Promise<{ look: Look; entry: ChainEntry } | null> {
  const call = input.call ?? realCall
  const now = input.now ?? Date.now
  // Lite models first: they see well enough for this and have far more free requests a day.
  const vision = input.chain
    .filter((e) => e.provider === 'gemini' && !input.simulateDown?.includes('gemini') && (input.coolingUntil?.get(modelKey(e)) ?? 0) <= now())
    .sort((a, b) => Number(b.model.includes('lite')) - Number(a.model.includes('lite')))
  for (const entry of vision) {
    try {
      const reply = await call(entry, {
        messages: [
          { role: 'system', content: LOOK_INSTRUCTIONS },
          { role: 'user', content: [{ type: 'text', text: 'What is in this photo?' }, { type: 'image_url', image_url: { url: input.photo } }] },
        ],
        tools: [],
      }, { idleMs: 15_000 })
      const look = parseLook(reply.content)
      if (look) return { look, entry }
    } catch (err) {
      console.warn('look_at_photo failed on', entry.model, (err as Error).message)
    }
  }
  return null
}
