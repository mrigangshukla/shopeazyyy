// Copies the saved "Customers say…" summaries (shared/seed/review-summaries.json, written by
// npm run reviews:summarise) into a database's review_summaries table, for products it has.
// No AI calls and nothing deleted: a product that already has a summary keeps it.
//   npm run reviews:load        the dev branch
//   npm run reviews:load:prod   the live database
import { existsSync, readFileSync } from 'node:fs'
import { connect } from './db.ts'

type Saved = { product_id: string; summary: unknown; review_count: number; model: string }
const saved = JSON.parse(readFileSync('shared/seed/review-summaries.json', 'utf8')) as Saved[]

const dev = existsSync('.env.dev.local') ? readFileSync('.env.dev.local', 'utf8').match(/^DATABASE_URL_UNPOOLED=(.+)$/m)?.[1] : undefined
const where = dev && process.env.DATABASE_URL_UNPOOLED === dev ? 'dev' : 'live'

const c = connect()
await c.connect()
try {
  const r = await c.query(
    `INSERT INTO review_summaries (product_id, summary, review_count, model)
     SELECT s.product_id, s.summary, s.review_count, s.model
     FROM jsonb_to_recordset($1::jsonb) AS s(product_id text, summary jsonb, review_count int, model text)
     JOIN products p ON p.id = s.product_id
     ON CONFLICT (product_id) DO NOTHING`,
    [JSON.stringify(saved)],
  )
  const [{ n }] = (await c.query('SELECT count(*)::int AS n FROM review_summaries')).rows as { n: number }[]
  console.log(`${where}: added ${r.rowCount} of ${saved.length} saved summaries; ${n} products now have one.`)
} finally {
  await c.end()
}
