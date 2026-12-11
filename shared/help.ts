// Help Center: short articles in help/*.md, bundled into shared/help.gen.ts by
// scripts/build-prompts.ts. Policy numbers in them are placeholders like {{RETURN_DAYS}}, filled in
// from the code at build time, so an article can never disagree with the rules the store enforces.
// The same search serves the /help page and Sylvie's search_help tool.
import { DELIVERY_FEE, FREE_DELIVERY_THRESHOLD } from './orders.ts'
import { FAILED_PAYMENT_REFUND_DAYS, REFUND_DAYS, RETURN_DAYS } from './policy.ts'
import { HOLD_MINUTES, MAX_QTY } from './shop.ts'
import { LOCK_MINUTES, MAX_FAILED_LOGINS } from './auth/rules.ts'
import { MAX_COMPARE } from './compare.ts'
import { MAX_WISHLIST } from './wishlist.ts'

const inr = (n: number) => `₹${n.toLocaleString('en-IN')}`

/** Every placeholder an article (or Sylvie's prompt) may use. */
export const POLICY_VALUES: Record<string, string> = {
  RETURN_DAYS: String(RETURN_DAYS),
  REFUND_DAYS,
  FAILED_PAYMENT_REFUND_DAYS,
  FREE_DELIVERY_OVER: inr(FREE_DELIVERY_THRESHOLD),
  DELIVERY_FEE: inr(DELIVERY_FEE),
  HOLD_MINUTES: String(HOLD_MINUTES),
  MAX_QTY: String(MAX_QTY),
  MAX_FAILED_LOGINS: String(MAX_FAILED_LOGINS),
  LOCK_MINUTES: String(LOCK_MINUTES),
  MAX_COMPARE: String(MAX_COMPARE),
  MAX_WISHLIST: String(MAX_WISHLIST),
}

/** Replaces {{NAME}} placeholders; an unknown one is an error, so a typo fails the build. */
export function fillPolicy(text: string, where = 'text'): string {
  return text.replace(/\{\{([A-Z_]+)\}\}/g, (_, name: string) => {
    const v = POLICY_VALUES[name]
    if (v === undefined) throw new Error(`${where}: unknown placeholder {{${name}}}`)
    return v
  })
}

export interface HelpArticle {
  slug: string
  title: string
  /** One sentence, shown in lists and search results. */
  summary: string
  /** Extra words people might search with (Hinglish too), not shown. */
  keywords: string[]
  /** Markdown: "## " headings, paragraphs, "- " lists, **bold** and [links](/path). */
  body: string
}

/** Reads one help/*.md file: a "---" front matter block (title, summary, keywords), then the body. */
export function parseArticle(slug: string, raw: string): HelpArticle {
  const m = raw.replace(/\r\n/g, '\n').match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/)
  if (!m) throw new Error(`help/${slug}.md: missing the --- front matter`)
  const meta = Object.fromEntries(m[1].split('\n').map((l) => l.match(/^(\w+):\s*(.*)$/)).filter((x) => x).map((x) => [x![1], x![2].trim()]))
  if (!meta.title || !meta.summary) throw new Error(`help/${slug}.md: needs a title and a summary`)
  const where = `help/${slug}.md`
  return {
    slug,
    title: fillPolicy(meta.title, where),
    summary: fillPolicy(meta.summary, where),
    keywords: (meta.keywords ?? '').split(',').map((k) => k.trim().toLowerCase()).filter(Boolean),
    body: fillPolicy(m[2].trim(), where),
  }
}

export type Block = { type: 'h'; text: string } | { type: 'p'; text: string } | { type: 'ul'; items: string[] }

/** The body as blocks, for the page to render. Inline **bold** and [links](/x) stay in the text. */
export function toBlocks(body: string): Block[] {
  const out: Block[] = []
  for (const chunk of body.split(/\n{2,}/)) {
    const lines = chunk.split('\n').map((l) => l.trim()).filter(Boolean)
    if (!lines.length) continue
    if (lines[0].startsWith('## ')) {
      out.push({ type: 'h', text: lines[0].slice(3) })
      lines.shift()
      if (!lines.length) continue
    }
    if (lines.every((l) => l.startsWith('- '))) out.push({ type: 'ul', items: lines.map((l) => l.slice(2)) })
    else out.push({ type: 'p', text: lines.join(' ') })
  }
  return out
}

export type Inline = { type: 'text'; text: string } | { type: 'bold'; text: string } | { type: 'link'; text: string; href: string }

/** Splits text into plain, **bold** and [link](/path) pieces. Only links inside the site are kept as links. */
export function toInline(text: string): Inline[] {
  const out: Inline[] = []
  const re = /\*\*([^*]+)\*\*|\[([^\]]+)\]\(([^)\s]+)\)/g
  let last = 0
  for (const m of text.matchAll(re)) {
    if (m.index > last) out.push({ type: 'text', text: text.slice(last, m.index) })
    if (m[1] !== undefined) out.push({ type: 'bold', text: m[1] })
    else if (m[3].startsWith('/')) out.push({ type: 'link', text: m[2], href: m[3] })
    else out.push({ type: 'text', text: m[2] })
    last = m.index + m[0].length
  }
  if (last < text.length) out.push({ type: 'text', text: text.slice(last) })
  return out
}

/** The body as plain text (for Sylvie, and for searching). */
export const plainText = (body: string) => body.replace(/^## /gm, '').replace(/\*\*([^*]+)\*\*/g, '$1').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')

const STOP = new Set('a an and are can do does for from get how i if in is it me my of on or the to was what when where which who why will with you your this that there have has be not no kya hai ka ki ke mera meri mere mujhe kaise kab'.split(' '))

/** Lower-case word stems: "returns", "returned", "returning" all become "return". */
export function terms(text: string): string[] {
  return text.toLowerCase().normalize('NFKD').replace(/[^a-z0-9\s]/g, ' ').split(/\s+/)
    .filter((w) => w.length > 1 && !STOP.has(w))
    .map((w) => w.replace(/(ing|ed|es|s)$/, '') || w)
}

export interface HelpHit { article: HelpArticle; score: number }

/** Keyword search: title words count most, then keywords, then the summary, then the body. */
export function searchHelp(query: string, articles: HelpArticle[], limit = 3): HelpHit[] {
  const q = [...new Set(terms(query))]
  if (!q.length) return []
  const hits = articles.map((article) => {
    const title = new Set(terms(article.title))
    const keys = new Set(terms(article.keywords.join(' ')))
    const summary = new Set(terms(article.summary))
    const body = terms(plainText(article.body))
    let score = 0
    for (const t of q) {
      if (title.has(t)) score += 6
      if (keys.has(t)) score += 4
      if (summary.has(t)) score += 2
      score += Math.min(3, body.filter((w) => w === t).length) * 0.5
    }
    return { article, score }
  })
  return hits.filter((h) => h.score >= 2).sort((a, b) => b.score - a.score || a.article.title.localeCompare(b.article.title)).slice(0, limit)
}
