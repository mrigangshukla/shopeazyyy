// Scheduled hourly: re-summarises a few products whose reviews changed (see
// netlify/lib/review-summary-job.ts). Netlify runs it; it has no public URL.
import type { Config } from '@netlify/functions'
import { callModel } from '../lib/ai/client.ts'
import { buildChain } from '../lib/ai/providers.ts'
import { db } from '../lib/db.ts'
import { groqFirst } from '../lib/persona-job.ts'
import { refreshSummaries } from '../lib/review-summary-job.ts'

export const config: Config = { schedule: '45 * * * *' }

export default async (): Promise<Response> => {
  const r = await refreshSummaries({ sql: db(), call: callModel, chain: groqFirst(buildChain()) })
  console.log(`review-summaries: wrote ${r.done.length}, unreadable ${r.skipped.length}`)
  return new Response(null, { status: 204 })
}
