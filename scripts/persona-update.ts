// Runs the persona job once against the DEV database, for testing. Refuses anywhere else.
// Usage: npm run dev:persona            (chats quiet for 10 minutes, as on Netlify)
//        npm run dev:persona -- --now   (also chats that just ended)
import { readFileSync } from 'node:fs'
import { callModel } from '../netlify/lib/ai/client.ts'
import { buildChain } from '../netlify/lib/ai/providers.ts'
import { db } from '../netlify/lib/db.ts'
import { learnFromChats } from '../netlify/lib/persona-job.ts'

const dev = readFileSync('.env.dev.local', 'utf8').match(/^DATABASE_URL=(.+)$/m)?.[1]
if (!dev || process.env.DATABASE_URL !== dev) throw new Error('Refusing to run: not pointed at the dev branch (.env.dev.local)')
const r = await learnFromChats({ sql: db(), call: callModel, chain: buildChain(), quietMinutes: process.argv.includes('--now') ? 0 : 10, limit: 10, budgetMs: 120_000 })
console.log(JSON.stringify(r))
