import { createContext, useContext } from 'react'
import type { Channel, ChatEvent } from '../../shared/chat.ts'
import type { LiveState } from '../../shared/live.ts'
import type { Reply } from './stream.ts'

export interface Bubble {
  key: string
  role: 'customer' | 'sylvie' | 'admin'
  text: string
  /** The stored message's id, when known (restored history and live updates), to avoid showing one twice. */
  id?: number
  /** Sylvie's live reply (cards, pending action, status); absent for restored history. */
  reply?: Reply
  /** A photo the customer sent this session (data: URL, kept in memory only). */
  photo?: string
}

export interface ChatState {
  open: boolean
  setOpen: (open: boolean) => void
  bubbles: Bubble[]
  busy: boolean
  /** Text waiting in the input box (set by "Ask about this" shortcuts). */
  draft: string
  setDraft: (text: string) => void
  /** Opens the panel and sends a message. `onEvent` also receives each streamed event. */
  send: (text: string, channel?: Channel, opts?: { onEvent?: (e: ChatEvent) => void; quiet?: boolean; photo?: string }) => Promise<void>
  /** Opens the panel with a message ready to edit and send. */
  compose: (text: string) => void
  /** Goes up on every compose(), so the input can put the cursor after the started message. */
  composed: number
  newChat: () => void
  restoring: boolean
  /** Who answers now: Sylvie, waiting for a person, or a team member (shared/live.ts). */
  live: LiveState
  /** "Talk to a person". */
  requestHuman: () => Promise<void>
}

export const ChatContext = createContext<ChatState | null>(null)

export function useChat(): ChatState {
  const ctx = useContext(ChatContext)
  if (!ctx) throw new Error('useChat must be used inside <ChatProvider>')
  return ctx
}
