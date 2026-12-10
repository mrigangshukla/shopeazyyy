// What Sylvie knows at the start of a reply: the shared prompt, the provider's overlay, and a
// "This conversation" section with the customer's profile, recent conversations and open tickets.
import type { Channel } from '../../../shared/chat.ts'
import { detectLanguage, LANGUAGE_RULE, type Language } from '../../../shared/language.ts'
import type { PersonaData } from '../../../shared/seed/generate.ts'
import type { Message, ToolCall } from './client.ts'
import { PROMPTS } from './prompts.gen.ts'
import type { ProviderId } from './providers.ts'

export interface CustomerContext {
  name: string | null
  signedIn: boolean
  verifiedOrders: string[]
  persona: PersonaData | null
  recent: { when: string; channel: string; summary: string }[]
  openTickets: { id: string; subject: string; status: string }[]
  walletBalance: number | null
}

const CHANNEL_NOTES: Record<Channel, string> = {
  chat: 'Channel: the chat window. Light formatting is fine.',
  voice: 'Channel: a voice call. Your words are spoken aloud: no markdown, lists, links or emojis (prices like ₹1,299 are read out fine); keep each reply to one or two short sentences.',
  search: 'Channel: the "Ask AI" search bar, shown on a results page with large product cards. The customer wants products: search right away (limit 6), then answer in one or two lines: the Best pick and why, and the Picked-for-you product if there is one. The cards show the details.',
}

export function describeCustomer(c: CustomerContext): string {
  const lines: string[] = []
  if (c.signedIn) {
    lines.push(`The customer is signed in${c.name ? ` as ${c.name.split(' ')[0]}` : ''}.`)
    if (c.walletBalance) lines.push(`Store wallet balance: ₹${c.walletBalance.toLocaleString('en-IN')}.`)
  } else {
    lines.push('The customer is not signed in (a guest). They can browse; for order help they must verify an order with its ID and email. Adding to cart needs signing in.')
    if (c.verifiedOrders.length) lines.push(`Orders verified in this chat: ${c.verifiedOrders.join(', ')}.`)
  }
  const p = c.persona
  if (p) {
    const s = p.shopping
    const bits = [
      Object.keys(s.sizes).length ? `sizes ${Object.entries(s.sizes).map(([k, v]) => `${k} ${v}`).join(', ')}` : '',
      s.favourite_colors.length ? `likes ${s.favourite_colors.join(', ')}` : '',
      s.favourite_brands.length ? `brands bought: ${s.favourite_brands.join(', ')}` : '',
      s.favourite_categories.length ? `shops mostly in ${s.favourite_categories.join(', ')}` : '',
      s.usual_budget ? `usually spends about ₹${s.usual_budget.toLocaleString('en-IN')} per item` : '',
      s.style_notes.length ? `style: ${s.style_notes.join(', ')}` : '',
      s.gifting ? 'often buys gifts' : '',
    ].filter(Boolean)
    if (bits.length) lines.push(`Shopping profile: ${bits.join('; ')}.`)
    lines.push(`Often writes in ${p.communication.language === 'hinglish' ? 'Hinglish' : 'English'} (reply in the language of their latest message, not this). Likes ${p.communication.reply_length} replies.`)
    if (p.support.frustration_flags.length) lines.push(`Be extra careful: ${p.support.frustration_flags.join('; ')}.`)
  }
  if (c.recent.length) lines.push(`Recent conversations:\n${c.recent.map((r) => `- ${r.when} (${r.channel}): ${r.summary}`).join('\n')}`)
  if (c.openTickets.length) lines.push(`Open tickets: ${c.openTickets.map((t) => `${t.id} "${t.subject}" (${t.status})`).join('; ')}.`)
  return lines.join('\n')
}

/**
 * `latest` is the customer's newest message: its language decides the reply's (see shared/language.ts).
 * `upset`: what shared/upset.ts noticed in it, if the customer seems upset.
 */
export function systemPrompt(provider: ProviderId, channel: Channel, customer: CustomerContext, now = new Date(), latest?: string, upset?: string[]): string {
  const time = now.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: 'numeric', minute: '2-digit' })
  return [
    PROMPTS.base,
    PROMPTS[provider] ?? '',
    `## This conversation\nNow: ${time} (India).\n${CHANNEL_NOTES[channel]}\n${describeCustomer(customer)}`,
    latest === undefined ? '' : `## Language for this reply\n${LANGUAGE_RULE[detectLanguage(latest)]}`,
    upset?.length ? `## The customer seems upset\nNoticed: ${upset.join(', ')}. Follow "Upset customers" above.` : '',
  ].filter(Boolean).join('\n\n')
}

export interface StoredMessage { role: string; content: string; tool_calls: ToolCall[] | null; tool_call_id: string | null }

/**
 * Turns stored rows into model messages. Keeps the last `limit` rows but starts at a customer
 * message, so the history never begins with a tool result whose call was cut off.
 */
export function toModelHistory(rows: StoredMessage[], limit = 40): Message[] {
  let start = Math.max(0, rows.length - limit)
  while (start < rows.length && rows[start].role !== 'customer') start++
  const out: Message[] = []
  for (const r of rows.slice(start)) {
    if (r.role === 'customer') out.push({ role: 'user', content: r.content })
    else if (r.role === 'sylvie') out.push(r.tool_calls?.length ? { role: 'assistant', content: r.content || null, tool_calls: r.tool_calls } : { role: 'assistant', content: r.content })
    else if (r.role === 'tool' && r.tool_call_id) out.push({ role: 'tool', tool_call_id: r.tool_call_id, content: r.content })
    else if (r.role === 'admin') out.push({ role: 'assistant', content: `(A ShopEazyyy team member wrote:) ${r.content}` })
  }
  return out
}

const HINT: Record<Language, string> = { english: 'Reply in English.', hinglish: 'Reply in Hinglish.', hindi: 'Reply in Hindi (Devanagari).' }

/**
 * Adds a short language hint to the latest customer message, in the copy sent to the model only.
 * Small models follow the language of a long conversation over a rule at the top of the prompt.
 */
/** The hint for a customer message ("Reply in English."), also repeated after tool results (see runTurn). */
export const languageHint = (text: string) => HINT[detectLanguage(text)]

export function withLanguageHint(history: Message[]): Message[] {
  const i = history.findLastIndex((m) => m.role === 'user')
  if (i < 0) return history
  const text = history[i].content
  if (typeof text !== 'string') return history
  return history.map((x, j) => (j === i ? { ...x, content: `${text}\n\n[${HINT[detectLanguage(text)]}]` } : x))
}
