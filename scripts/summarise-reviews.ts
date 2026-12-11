// Writes "Customers say…" summaries for every product that needs one, on the database in
// DATABASE_URL (the dev branch with npm run reviews:summarise), then saves the seed products'
// summaries to shared/seed/review-summaries.json so `npm run db:seed` restores them for free.
//   npm run reviews:summarise -- [--model gemini:gemini-3.5-flash-lite] [--limit 300] [--pause 4500]
//   npm run reviews:summarise -- --export-only     just rewrite the JSON from the database
import { writeFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { callModel } from '../netlify/lib/ai/client.ts'
import { isProvider } from '../netlify/lib/ai/providers.ts'
import { db } from '../netlify/lib/db.ts'
import { refreshSummaries } from '../netlify/lib/review-summary-job.ts'

const { values } = parseArgs({
  options: {
    model: { type: 'string', default: 'gemini:gemini-3.5-flash-lite' },
    limit: { type: 'string', default: '300' },
    pause: { type: 'string', default: '4500' }, // Gemini free tier: 15 requests a minute
    'export-only': { type: 'boolean', default: false },
  },
})
const [provider, ...rest] = values.model.split(':')
if (!isProvider(provider)) throw new Error(`--model ${values.model}: expected provider:model`)
const sql = db()

if (!values['export-only']) {
  let n = 0
  const r = await refreshSummaries({
    sql, call: callModel, chain: [{ provider, model: rest.join(':') }],
    limit: Number(values.limit), budgetMs: 3_600_000, pauseMs: Number(values.pause),
    onProduct: (id, result) => console.log(`${++n} ${id}: ${typeof result === 'string' ? result : 'ok'}`),
  })
  console.log(`wrote ${r.done.length}, unreadable ${r.skipped.length}${r.done.length + r.skipped.length < n ? ', stopped: model unavailable (out of quota?)' : ''}`)
}

const rows = (await sql`SELECT s.product_id, s.summary, s.review_count, s.model FROM review_summaries s
  JOIN products p ON p.id = s.product_id JOIN sellers se ON se.id = p.seller_id WHERE se.is_seed ORDER BY s.product_id`) as Record<string, unknown>[]
writeFileSync('shared/seed/review-summaries.json', `${JSON.stringify(rows, null, 1)}\n`)
console.log(`saved ${rows.length} seed product summaries to shared/seed/review-summaries.json`)
