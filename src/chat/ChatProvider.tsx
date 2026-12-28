// Holds the conversation with Sylvie: sends messages, reads her streamed reply, and restores the
// chat after a reload. The browser remembers which conversation it's in (plus, for guests, the
// token that proves it's theirs) in localStorage; signing out forgets it.
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { Channel, ChatEvent, ChatHistory, ChatMessage, LiveUpdate } from '../../shared/chat.ts'
import { LIVE_POLL_MS, type LiveState } from '../../shared/live.ts'
import { DEFAULT_PHOTO_ASK } from '../../shared/photo.ts'
import { useAuth } from '../auth/context.ts'
import { useCart } from '../cart/context.ts'
import { reloadWishlist } from '../lib/wishlist.ts'
import { ChatContext, type Bubble, type ChatState } from './context.ts'
import { applyEvent, emptyReply, readEvents, type Reply } from './stream.ts'

const KEY = 'sylvie.conversation'

export interface SendOptions {
  /** Also receive each streamed event (the voice call speaks the text as it arrives). */
  onEvent?: (e: ChatEvent) => void
  /** Don't open the chat panel (the Ask AI results page shows the answer itself). */
  quiet?: boolean
  /** Photo search: a shrunk JPEG data: URL (src/lib/photo.ts). Shown in this tab only, never stored. */
  photo?: string
}
interface Saved { userId: string | null; id: string | null; token?: string }

function load(): Saved | null {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? 'null') as Saved | null
  } catch {
    return null
  }
}
const save = (s: Saved) => localStorage.setItem(KEY, JSON.stringify(s))

let keyN = 0
const nextKey = () => `b${++keyN}`

export function ChatProvider({ children }: { children: ReactNode }) {
  const { user, loading: authLoading } = useAuth()
  const { refresh: refreshCart } = useCart()
  const [open, setOpen] = useState(false)
  const [bubbles, setBubbles] = useState<Bubble[]>([])
  const [busy, setBusy] = useState(false)
  const [draft, setDraft] = useState('')
  const [composed, setComposed] = useState(0)
  const [restoring, setRestoring] = useState(false)
  const [live, setLive] = useState<LiveState>('sylvie')
  const conv = useRef<Saved>({ userId: null, id: null })
  /** The newest stored message this tab has shown, for the live poll's `after`. */
  const lastId = useRef(0)
  /** Something was sent (or a new chat started) since the saved chat began loading. */
  const touched = useRef(false)
  const userId = user?.id ?? null

  /** Adds stored messages (live updates) that aren't on screen yet. */
  const addStored = useCallback((ms: ChatMessage[]) => {
    if (!ms.length) return
    lastId.current = Math.max(lastId.current, ...ms.map((m) => m.id))
    setBubbles((bs) => {
      const shown = new Set(bs.map((b) => b.id).filter(Boolean))
      const fresh = ms.filter((m) => !shown.has(m.id)).map((m): Bubble => ({ key: nextKey(), id: m.id, role: m.role, text: m.content }))
      return fresh.length ? [...bs, ...fresh] : bs
    })
  }, [])

  // Restore the conversation once we know who is signed in (and again when that changes).
  useEffect(() => {
    if (authLoading) return
    let cancelled = false
    touched.current = false
    // State is set from a microtask, not synchronously inside the effect.
    const later = (fn: () => void) => queueMicrotask(() => { if (!cancelled) fn() })
    let saved = load()
    // A signed-in user's chat isn't shown to whoever uses the browser after they sign out.
    if (saved?.userId && saved.userId !== userId) {
      localStorage.removeItem(KEY)
      saved = null
    }
    conv.current = { userId: saved?.userId ?? null, id: saved?.id ?? null, token: saved?.token }
    // An explicit "new chat" is remembered as id null: don't pull the old one back.
    if ((saved && !saved.id) || (!saved && !userId)) {
      later(() => setBubbles((bs) => (conv.current.id ? bs : [])))
      return () => { cancelled = true }
    }
    const params = new URLSearchParams()
    if (saved?.id) params.set('conversationId', saved.id)
    if (saved?.token) params.set('token', saved.token)
    later(() => setRestoring(true))
    fetch(`/api/chat?${params}`, { credentials: 'same-origin' })
      .then((r) => (r.ok ? (r.json() as Promise<ChatHistory>) : null))
      .then((h) => {
        // Too late to show the saved chat: it would wipe what they just wrote. It's all there on the next visit.
        if (cancelled || !h || touched.current) return
        if (!h.conversationId) {
          conv.current = { userId, id: null }
          setBubbles([])
          setLive('sylvie')
          return
        }
        conv.current = { userId: userId ?? conv.current.userId, id: h.conversationId, token: conv.current.token }
        save(conv.current)
        const restored: Bubble[] = h.messages.map((m) => ({ key: nextKey(), id: m.id, role: m.role, text: m.content }))
        lastId.current = Math.max(0, ...h.messages.map((m) => m.id))
        setLive(h.live)
        // A proposal still waiting for a yes gets its buttons back on the last reply.
        const last = [...restored].reverse().find((b) => b.role === 'sylvie')
        if (h.pendingAction && last) last.reply = { ...emptyReply(), text: last.text, status: null, done: true, action: h.pendingAction }
        setBubbles(restored)
      })
      .catch(() => {})
      .finally(() => { if (!cancelled) setRestoring(false) })
    return () => { cancelled = true }
  }, [authLoading, userId])

  const send = useCallback(async (raw: string, channel: Channel = 'chat', opts: SendOptions = {}) => {
    const text = raw.trim() || (opts.photo ? DEFAULT_PHOTO_ASK : '')
    if (!text || busy) {
      opts.onEvent?.({ type: 'error', message: busy ? 'Sylvie is still answering.' : 'Nothing to send.' })
      return
    }
    if (!opts.quiet) setOpen(true)
    touched.current = true
    setBusy(true)
    setDraft('')
    const sylvieKey = nextKey()
    let toTeam = false
    let reply: Reply = opts.photo ? { ...emptyReply(), status: 'Looking at your photo…' } : emptyReply()
    setBubbles((bs) => [...bs, { key: nextKey(), role: 'customer', text, photo: opts.photo }, { key: sylvieKey, role: 'sylvie', text: '', reply }])
    const fail = (message: string) => {
      update({ ...reply, status: null, done: true, error: message })
      opts.onEvent?.({ type: 'error', message })
    }
    const update = (r: Reply) => {
      reply = r
      setBubbles((bs) => bs.map((b) => (b.key === sylvieKey ? { ...b, text: r.text, reply: r } : b)))
    }
    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ message: text, channel, conversationId: conv.current.id ?? undefined, token: conv.current.token, photo: opts.photo }),
      })
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string }
        fail(data.error ?? 'Sylvie could not answer right now. Please try again.')
        return
      }
      await readEvents(res, (e) => {
        if (e.type === 'start') {
          const fresh = e.conversationId !== conv.current.id
          conv.current = { userId: fresh ? userId : (conv.current.userId ?? userId), id: e.conversationId, token: e.token ?? (fresh ? undefined : conv.current.token) }
          save(conv.current)
          return
        }
        if (e.type === 'live') {
          setLive(e.state)
          // A team member has the chat: no reply from Sylvie is coming, so drop her empty bubble.
          if (e.state === 'human') {
            toTeam = true
            setBubbles((bs) => bs.filter((b) => b.key !== sylvieKey))
          }
          opts.onEvent?.(e)
          return
        }
        update(applyEvent(reply, e))
        opts.onEvent?.(e)
      })
      if (!reply.done && !toTeam) {
        if (reply.text) {
          update({ ...reply, status: null, done: true })
          opts.onEvent?.({ type: 'done', provider: null, model: null })
        } else fail('The reply was cut off. Please try again.')
      }
      if (reply.tools.includes('confirm_action')) {
        void refreshCart()
        reloadWishlist()
      }
    } catch {
      fail('Could not reach Sylvie. Check your connection and try again.')
    } finally {
      setBusy(false)
    }
  }, [busy, userId, refreshCart])

  const requestHuman = useCallback(async () => {
    const id = conv.current.id
    if (!id || busy) return
    try {
      const res = await fetch('/api/chat/human', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ conversationId: id, token: conv.current.token }),
      })
      if (!res.ok) return
      const r = (await res.json()) as { live: LiveState; message: ChatMessage }
      setLive(r.live)
      addStored([r.message])
    } catch {
      // offline: the button stays, they can try again
    }
  }, [busy, addStored])

  // While a person is asked for or in the chat, and the panel is open, check for their messages.
  useEffect(() => {
    if (!open || live === 'sylvie') return
    let stopped = false
    const poll = async () => {
      const id = conv.current.id
      if (!id) return
      const params = new URLSearchParams({ conversationId: id, after: String(lastId.current) })
      if (conv.current.token) params.set('token', conv.current.token)
      try {
        const res = await fetch(`/api/chat/live?${params}`, { credentials: 'same-origin' })
        if (!res.ok || stopped) return
        const u = (await res.json()) as LiveUpdate
        addStored(u.messages)
        setLive(u.live)
      } catch {
        // try again next time
      }
    }
    const t = setInterval(() => void poll(), LIVE_POLL_MS)
    return () => {
      stopped = true
      clearInterval(t)
    }
  }, [open, live, addStored])

  const compose = useCallback((text: string) => {
    setDraft(text)
    setOpen(true)
    setComposed((n) => n + 1)
  }, [])

  const newChat = useCallback(() => {
    if (busy) return
    touched.current = true
    conv.current = { userId, id: null }
    save(conv.current)
    lastId.current = 0
    setBubbles([])
    setDraft('')
    setLive('sylvie')
  }, [busy, userId])

  const value = useMemo<ChatState>(
    () => ({ open, setOpen, bubbles, busy, draft, setDraft, send, compose, composed, newChat, restoring, live, requestHuman }),
    [open, bubbles, busy, draft, send, compose, composed, newChat, restoring, live, requestHuman],
  )
  return <ChatContext.Provider value={value}>{children}</ChatContext.Provider>
}
