// Scheduled every 15 minutes: learns from signed-in customers' chats that have gone quiet
// (see netlify/lib/persona-job.ts). Netlify runs it; it has no public URL.
import type { Config } from '@netlify/functions'
import { callModel } from '../lib/ai/client.ts'
import { buildChain } from '../lib/ai/providers.ts'
import { db } from '../lib/db.ts'
import { learnFromChats } from '../lib/persona-job.ts'

export const config: Config = { schedule: '*/15 * * * *' }

export default async (): Promise<Response> => {
  const r = await learnFromChats({ sql: db(), call: callModel, chain: buildChain() })
  console.log(`persona-update: learned from ${r.learned.length} chat(s) (${r.learned.map((l) => l.model).join(", ")}), skipped ${r.skipped.length}`)
  return new Response(null, { status: 204 })
}
