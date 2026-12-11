// Reading Sylvie's streamed reply (newline-delimited JSON) and folding its events into one message.
import type { ChatEvent } from '../../shared/chat.ts'

export type ChatProduct = Extract<ChatEvent, { type: 'products' }>['items'][number]
export type ChatCompare = Extract<ChatEvent, { type: 'compare' }>['items']

export const BADGE_TEXT = { best_pick: 'Best pick', for_you: 'Picked for you' } as const

/** Sylvie's reply as it builds up. */
export interface Reply {
  text: string
  /** Where the current step's text starts: a 'reset' drops everything after it. */
  mark: number
  status: string | null
  products: ChatProduct[]
  /** Products Sylvie compared (the latest comparison in this reply). */
  compare: ChatCompare | null
  /** Help Center articles she answered from. */
  help: { slug: string; title: string }[]
  action: { id: string; summary: string } | null
  ticketId: string | null
  /** Shown once, in this reply only (not saved anywhere). */
  resetTicket: { id: string; pin: string } | null
  error: string | null
  tools: string[]
  done: boolean
}

export const emptyReply = (): Reply => ({ text: '', mark: 0, status: 'Thinking…', products: [], compare: null, help: [], action: null, ticketId: null, resetTicket: null, error: null, tools: [], done: false })

const TOOL_STATUS: Record<string, string> = {
  search_products: 'Searching products…',
  search_help: 'Checking our help pages…',
  get_wishlist: 'Checking your wishlist…',
  add_to_wishlist: 'Getting that ready…',
  get_product: 'Looking at the product…',
  list_orders: 'Checking your orders…',
  get_order: 'Checking your order…',
  verify_order: 'Verifying your order…',
  cancel_items: 'Checking what can be cancelled…',
  return_item: 'Checking the return…',
  request_password_reset: 'Opening a ticket for the team…',
  exchange_item: 'Checking the exchange…',
  add_to_cart: 'Checking stock…',
  create_ticket: 'Preparing a ticket…',
  confirm_action: 'On it…',
  payment_issues: 'Checking your payments…',
  list_tickets: 'Checking your tickets…',
  delivery_estimate: 'Checking delivery times…',
  compare_products: 'Comparing them…',
}

/**
 * Adds a search's cards to the ones already shown in this reply. A product keeps the badges it has
 * earned; a badge given in the newer search moves to that product (only one Best pick, one Picked for you).
 */
export function mergeProducts(prev: ChatProduct[], items: ChatProduct[]): ChatProduct[] {
  const newBadges = new Set(items.flatMap((p) => p.badges))
  const fresh = new Map(items.map((p) => [p.id, p]))
  const kept = prev.map((p) => {
    const badges = p.badges.filter((b) => !newBadges.has(b))
    const now = fresh.get(p.id)
    return now ? { ...now, badges: [...new Set([...badges, ...now.badges])] } : { ...p, badges }
  })
  return [...kept, ...items.filter((p) => !prev.some((q) => q.id === p.id))]
}

export function applyEvent(r: Reply, e: ChatEvent): Reply {
  switch (e.type) {
    case 'text':
      return { ...r, text: r.text + e.delta, status: null }
    case 'reset':
      // That provider failed mid-reply; another one is starting this step again.
      return { ...r, text: r.text.slice(0, r.mark), status: 'Thinking…' }
    case 'tool':
      return { ...r, mark: r.text.length, status: TOOL_STATUS[e.name] ?? 'Working on it…', tools: [...r.tools, e.name] }
    case 'products':
      return { ...r, products: mergeProducts(r.products, e.items) }
    case 'compare':
      return { ...r, compare: e.items }
    case 'help':
      return { ...r, help: [...r.help, ...e.articles.filter((a) => !r.help.some((h) => h.slug === a.slug))] }
    case 'action':
      return { ...r, action: { id: e.id, summary: e.summary } }
    case 'ticket':
      return { ...r, ticketId: e.id }
    case 'reset_ticket':
      return { ...r, resetTicket: { id: e.id, pin: e.pin } }
    case 'done':
      return { ...r, status: null, done: true, ticketId: e.ticketId ?? r.ticketId }
    case 'error':
      return { ...r, status: null, done: true, error: e.message }
    default:
      return r
  }
}

/** Reads the response body line by line and calls onEvent for each event. */
export async function readEvents(res: Response, onEvent: (e: ChatEvent) => void): Promise<void> {
  if (!res.body) return
  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let buf = ''
  const emit = (line: string) => {
    if (!line.trim()) return
    try {
      onEvent(JSON.parse(line) as ChatEvent)
    } catch {
      // ignore a malformed line rather than losing the whole reply
    }
  }
  for (;;) {
    const { value, done } = await reader.read()
    if (done) break
    buf += decoder.decode(value, { stream: true })
    let nl: number
    while ((nl = buf.indexOf('\n')) >= 0) {
      emit(buf.slice(0, nl))
      buf = buf.slice(nl + 1)
    }
  }
  emit(buf + decoder.decode())
}

/** Very small, safe formatting for Sylvie's text: paragraphs, "- " lists and **bold**. */
export type Block = { kind: 'p'; spans: Span[] } | { kind: 'ul'; items: Span[][] }
export type Span = { text: string; bold: boolean }

export function spans(line: string): Span[] {
  const out: Span[] = []
  const re = /\*\*(.+?)\*\*/g
  let last = 0
  for (const m of line.matchAll(re)) {
    if (m.index > last) out.push({ text: line.slice(last, m.index), bold: false })
    out.push({ text: m[1], bold: true })
    last = m.index + m[0].length
  }
  if (last < line.length) out.push({ text: line.slice(last), bold: false })
  // leftover single asterisks (italics) are just dropped
  return out.map((s) => ({ ...s, text: s.text.replace(/(^|\s)\*(\S[^*]*?)\*(?=\s|$|[.,!?])/g, '$1$2') }))
}

export function blocks(text: string): Block[] {
  const out: Block[] = []
  for (const raw of text.replace(/\r/g, '').split('\n')) {
    const line = raw.trim()
    const item = /^[-*•]\s+(.*)$/.exec(line) ?? /^\d+[.)]\s+(.*)$/.exec(line)
    if (item) {
      const prev = out[out.length - 1]
      if (prev?.kind === 'ul') prev.items.push(spans(item[1]))
      else out.push({ kind: 'ul', items: [spans(item[1])] })
    } else if (line) {
      out.push({ kind: 'p', spans: spans(line.replace(/^#+\s*/, '')) })
    }
  }
  return out
}
