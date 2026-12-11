// Chat API shapes shared by /api/chat and the chat widget.
import { z } from 'zod'
import type { Badge } from './recommend.ts'
import type { CompareItem } from './compare.ts'
import type { LiveState } from './live.ts'
import { MAX_PHOTO_CHARS, PHOTO_DATA_URL } from './photo.ts'
import type { ProductCard } from './shop.ts'

export const CHANNELS = ['chat', 'voice', 'search'] as const
export type Channel = (typeof CHANNELS)[number]
export const MAX_MESSAGE_CHARS = 2000

export const chatSchema = z.object({
  message: z.string().trim().min(1, 'Type a message').max(MAX_MESSAGE_CHARS, `Keep it under ${MAX_MESSAGE_CHARS} characters`),
  conversationId: z.string().max(40).optional(),
  /** Guests only: proves the conversation is theirs. */
  token: z.string().max(100).optional(),
  channel: z.enum(CHANNELS).default('chat'),
  /** Photo search: a shrunk JPEG as a data: URL. Described by a vision model, then thrown away. */
  photo: z.string().max(MAX_PHOTO_CHARS, 'That photo is too large').regex(PHOTO_DATA_URL, 'Send a JPEG, PNG or WebP photo').optional(),
})
export type ChatRequest = z.input<typeof chatSchema>

/** One line of the streamed (newline-delimited JSON) reply. */
export type ChatEvent =
  | { type: 'start'; conversationId: string; token?: string }
  | { type: 'text'; delta: string }
  /** Drop the text streamed since the last tool step: that provider failed and another is answering. */
  | { type: 'reset' }
  | { type: 'tool'; name: string }
  /** Products Sylvie found, for the widget to show as cards: why each was picked, and "Best pick" / "Picked for you" badges. */
  | { type: 'products'; items: (ProductCard & { why: string[]; badges: Badge[] })[] }
  /** Products Sylvie compared side by side, for the widget to show as a small table. */
  | { type: 'compare'; items: CompareItem[] }
  /** Help Center articles Sylvie answered from, linked under her reply. */
  | { type: 'help'; articles: { slug: string; title: string }[] }
  /** Sylvie proposed an action and is waiting for the customer's yes. */
  | { type: 'action'; id: string; summary: string }
  | { type: 'ticket'; id: string }
  /** A password-reset ticket: its PIN is shown to the customer only, never sent to the AI. */
  | { type: 'reset_ticket'; id: string; pin: string }
  /** Who answers now (shared/live.ts). 'human': a team member has the chat, so Sylvie won't reply to this message. */
  | { type: 'live'; state: LiveState }
  | { type: 'done'; provider: string | null; model: string | null; ticketId?: string }
  | { type: 'error'; message: string }

export interface ChatMessage { id: number; role: 'customer' | 'sylvie' | 'admin'; content: string; at: string }
export interface ChatHistory {
  conversationId: string | null
  messages: ChatMessage[]
  pendingAction: { id: string; summary: string } | null
  live: LiveState
}
/** GET /api/chat/live: what the team (or Sylvie, on a hand-over) wrote since `after`, and who answers now. */
export interface LiveUpdate { live: LiveState; messages: ChatMessage[] }
export const humanSchema = z.object({ conversationId: z.string().max(40), token: z.string().max(100).optional() })
