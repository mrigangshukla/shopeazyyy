// Writes "Customers say…" summaries for products whose reviews changed (or that have none yet).
// Run hourly by netlify/functions/review-summaries.ts (a few products, Groq first so it doesn't
// use the chat's Gemini quota) and in bulk by scripts/summarise-reviews.ts.
import type { NeonQueryFunction } from '@neondatabase/serverless'
import { MIN_REVIEWS, parseSummary, reviewsPrompt, SUMMARY_INSTRUCTIONS, type ReviewSummary } from '../../shared/review-summary.ts'
import { ProviderError, type CallModel } from './ai/client.ts'
import type { ChainEntry } from './ai/providers.ts'

export interface SummaryDeps {
  sql: NeonQueryFunction<false, false>
  call: CallModel
  /** Models to try, in order, for each product. */
  chain: ChainEntry[]
  /** At most this many products per run (default 3: a scheduled function has 30 seconds). */
  limit?: number
  /** Stop starting new products after this long (default 20 s). */
  budgetMs?: number
  /** Called after each product (the bulk script logs progress). */
  onProduct?: (id: string, result: { model: string } | 'unreadable' | 'unavailable') => void
  /** Pause between products, for per-minute limits (default 0). */
  pauseMs?: number
}

interface Due { id: string; name: string; n: number }

/** Products with enough reviews whose summary is missing or was made from a different number of reviews; most-reviewed first. */
export async function dueProducts(sql: SummaryDeps['sql'], limit: number): Promise<Due[]> {
  return (await sql`SELECT p.id, p.name, c.n FROM products p
      JOIN (SELECT product_id, count(*)::int AS n FROM reviews GROUP BY product_id) c ON c.product_id = p.id
      LEFT JOIN review_summaries s ON s.product_id = p.id
    WHERE c.n >= ${MIN_REVIEWS} AND (s.product_id IS NULL OR s.review_count <> c.n)
    ORDER BY c.n DESC, p.id LIMIT ${limit}`) as Due[]
}

async function summarise(deps: SummaryDeps, input: string): Promise<{ summary: ReviewSummary; model: string } | 'unreadable' | 'unavailable'> {
  let replied = false
  for (const entry of deps.chain) {
    try {
      const reply = await deps.call(entry, { messages: [{ role: 'system', content: SUMMARY_INSTRUCTIONS }, { role: 'user', content: input }], tools: [] }, { idleMs: 15_000 })
      replied = true
      const summary = parseSummary(reply.content)
      if (summary) return { summary, model: entry.model }
    } catch (err) {
      if (!(err instanceof ProviderError)) throw err
    }
  }
  return replied ? 'unreadable' : 'unavailable'
}

export async function refreshSummaries(deps: SummaryDeps): Promise<{ done: string[]; skipped: string[] }> {
  const { sql } = deps
  const started = Date.now()
  const done: string[] = []
  const skipped: string[] = []
  for (const p of await dueProducts(sql, deps.limit ?? 3)) {
    if (Date.now() - started > (deps.budgetMs ?? 20_000)) break
    const reviews = (await sql`SELECT rating, title, body FROM reviews WHERE product_id = ${p.id} ORDER BY created_at DESC`) as { rating: number; title: string; body: string }[]
    const result = await summarise(deps, reviewsPrompt(p.name, reviews))
    deps.onProduct?.(p.id, result)
    // Every model busy: stop and try again next run.
    if (result === 'unavailable') break
    if (result === 'unreadable') {
      skipped.push(p.id)
      continue
    }
    await sql`INSERT INTO review_summaries (product_id, summary, review_count, model, updated_at)
      VALUES (${p.id}, ${JSON.stringify(result.summary)}::jsonb, ${reviews.length}, ${result.model}, now())
      ON CONFLICT (product_id) DO UPDATE SET summary = EXCLUDED.summary, review_count = EXCLUDED.review_count, model = EXCLUDED.model, updated_at = now()`
    done.push(p.id)
    if (deps.pauseMs) await new Promise((r) => setTimeout(r, deps.pauseMs))
  }
  return { done, skipped }
}
