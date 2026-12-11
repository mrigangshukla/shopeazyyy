// Photo search: the customer sends Sylvie a photo, a vision model (Gemini) describes the item in it,
// and she searches the catalogue for that. The photo itself is never stored: only the short
// description is kept, inside the customer's message as "[Photo: …]".

/** Photos are shrunk in the browser to at most this many pixels on the long side (JPEG). */
export const PHOTO_MAX_SIDE = 768
/** A 768 px JPEG is ~60–150 kB; this leaves room and still keeps requests small. */
export const MAX_PHOTO_CHARS = 1_000_000
export const PHOTO_DATA_URL = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/
/** Sent when the customer adds a photo without typing anything. */
export const DEFAULT_PHOTO_ASK = 'Find me something like this.'

export const LOOK_INSTRUCTIONS = `You help an Indian online store search its catalogue from a customer's photo.
Reply with JSON only, no other text: {"product": true or false, "description": "...", "also": ["...", "..."]}
- product: true if the photo's main subject is something a shop could sell (clothes, shoes, gadgets, home items, beauty, books, sports gear).
- description: if product is true, under 15 words saying what one item is (if several show, the one the photo is mainly about; for a person, the most eye-catching thing they wear) the way a shopper would search for it: type, colour, material, pattern, style. Example: "black leather ankle boots with a block heel". No brand names.
- also: up to 2 other things in the photo a shop could sell, each under 8 words, the same way (empty list if none).
- If product is false (a person with nothing notable, a pet, a landscape, a screenshot of text), describe the photo in under 8 words.
- Never identify people, and never repeat names, numbers or addresses you can read in the photo.`

export interface Look { product: boolean; description: string; also: string[] }

/** The vision model's reply, or null if it isn't the JSON asked for. */
export function parseLook(reply: string): Look | null {
  const json = reply.match(/\{[\s\S]*\}/)?.[0]
  if (!json) return null
  try {
    const v = JSON.parse(json) as { product?: unknown; description?: unknown; also?: unknown }
    if (typeof v.product !== 'boolean' || typeof v.description !== 'string') return null
    const clean = (s: string, max: number) => s.replace(/[[\];\n]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max)
    const description = clean(v.description, 140)
    const also = (Array.isArray(v.also) ? v.also : []).filter((a): a is string => typeof a === 'string').map((a) => clean(a, 60)).filter(Boolean).slice(0, 2)
    return description ? { product: v.product, description, also } : null
  } catch {
    return null
  }
}

/** The note that stands in for the photo in the stored message (null: no vision model could look). */
export function photoNote(look: Look | null): string {
  if (!look) return "[Photo: couldn't be viewed right now]"
  const also = look.also.length ? `; also in it: ${look.also.join(', ')}` : ''
  return `[Photo: ${look.description}${look.product ? '' : " (not something we'd sell)"}${also}]`
}

/** Splits a stored customer message into its photo note (if any) and the typed text. */
export function splitPhoto(content: string): { photo: string | null; text: string } {
  const m = content.match(/^\[Photo: ([^\]]*)\]\n?/)
  return m ? { photo: m[1], text: content.slice(m[0].length) } : { photo: null, text: content }
}
