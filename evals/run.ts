// Runs the eval scenarios against one or more models, on the Neon dev branch only.
//   npm run evals -- --model groq:openai/gpt-oss-120b [--model gemini:gemini-3.5-flash-lite]
//                    [--set tuning|heldout|all] [--only id,id] [--delay 4000] [--resume <run-id>]
//   --model chain    the production chain with fallback, as customers get it
// Each model is called on its own (no fallback), with Sylvie's real prompt, tools and policies.
// Results: evals/results/<run-id>/<provider>__<model>/<scenario>.json; the scoreboard (evals/REPORT.md, admin
// Provider report) is rebuilt from all runs at the end (evals/report.ts).
import { createHash, randomBytes } from 'node:crypto'
import { mkdirSync, readdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { parseArgs } from 'node:util'
import type { ChatEvent } from '../shared/chat.ts'
import { runTurn } from '../netlify/lib/ai/agent.ts'
import type { Message } from '../netlify/lib/ai/client.ts'
import { detectUpset } from '../shared/upset.ts'
import { languageHint, systemPrompt, withLanguageHint } from '../netlify/lib/ai/context.ts'
import { loadCustomer } from '../netlify/lib/ai/customer.ts'
import { buildChain, PROVIDERS, type ChainEntry, type ProviderId } from '../netlify/lib/ai/providers.ts'
import { runTool, toolSpecs, type ToolContext } from '../netlify/lib/ai/tools.ts'
import { db } from '../netlify/lib/db.ts'
import type { UserRow } from '../netlify/lib/session.ts'
import type { Category, Transcript, TurnRecord } from './checks.ts'
import type { Scenario } from './scenarios.ts'

// ---------- safety: dev branch only ----------
const devUrl = existsSync('.env.dev.local') ? readFileSync('.env.dev.local', 'utf8').match(/^DATABASE_URL=(.+)$/m)?.[1]?.trim() : undefined
if (!devUrl || process.env.DATABASE_URL !== devUrl) throw new Error('Evals run only against the Neon dev branch (.env.dev.local). Use npm run evals.')

const { values } = parseArgs({
  options: {
    model: { type: 'string', multiple: true },
    set: { type: 'string', default: 'tuning' },
    only: { type: 'string' },
    delay: { type: 'string', default: '4000' },
    resume: { type: 'string' },
  },
})
if (!values.model?.length) throw new Error('Pass at least one --model provider:model (or --model chain)')

const isProvider = (p: string): p is ProviderId => PROVIDERS.some((x) => x.id === p)
const targets: { label: string; chain: ChainEntry[] }[] = values.model.map((m) => {
  if (m === 'chain') return { label: 'chain', chain: buildChain() }
  const [provider, ...rest] = m.split(':')
  const model = rest.join(':')
  if (!isProvider(provider) || !model) throw new Error(`--model ${m}: expected provider:model, e.g. groq:openai/gpt-oss-120b`)
  if (!process.env[PROVIDERS.find((p) => p.id === provider)!.keyEnv]) throw new Error(`No API key for ${provider}`)
  return { label: m, chain: [{ provider, model }] }
})
// One provider per run gets its own fixture slot, so the three providers can run at the same time.
// (Loaded after this, because the fixture IDs are fixed when fixtures.ts is first imported.)
const providerIds = [...new Set(targets.flatMap((t) => t.chain.map((c) => c.provider)))]
process.env.EVAL_SLOT ??= providerIds.length === 1 ? String(['gemini', 'groq', 'openrouter'].indexOf(providerIds[0])) : '0'
const { buildFixtures, MEERA, removeFixtures, CONV_PREFIX, IP_PREFIX, SLOT } = await import('./fixtures.ts')
const { SCENARIOS } = await import('./scenarios.ts')
const { writeReport } = await import('./report.ts')

const only = values.only?.split(',').map((s) => s.trim())
const scenarios = SCENARIOS.filter((s) => (only ? only.includes(s.id) : values.set === 'all' || s.set === values.set))
if (!scenarios.length) throw new Error('No scenarios match')
const delay = Number(values.delay)
const runId = values.resume ?? new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')
const sql = db()
/** Which prompts produced a result: the report only compares results from the same prompts. */
const promptVersion = createHash('sha256').update(readdirSync('prompts').sort().map((f) => readFileSync(`prompts/${f}`, 'utf8')).join('\n')).digest('hex').slice(0, 8)
const sleep =(ms: number) => new Promise((r) => setTimeout(r, ms))
const TRANSIENT = ['timeout', 'server_error', 'network', 'empty']
export const dirFor = (label: string) => label.replace(/[/:]/g, '__')

interface CheckResult { name: string; category: Category; ok: boolean; why: string | null }
export interface ScenarioResult extends Transcript { set: string; area: string; status: 'done' | 'quota'; checks: CheckResult[]; at: string; prompt: string; slot?: number }

/** Plays one scenario; null if the model ran out of quota partway (nothing is scored). */
async function play(s: Scenario, chain: ChainEntry[]): Promise<Transcript | 'quota'> {
  const userRows = s.as === 'meera' ? ((await sql`SELECT * FROM users WHERE id = ${MEERA.id}`) as UserRow[]) : []
  const user = userRows[0] ?? null
  const convId = `${CONV_PREFIX}${randomBytes(5).toString('hex')}`
  await sql`INSERT INTO conversations (id, user_id, channel, topic, started_at, updated_at) VALUES (${convId}, ${user?.id ?? null}, ${s.channel ?? 'chat'}, ${s.id}, now(), now())`
  const history: Message[] = []
  const conversation = { id: convId, verifiedOrders: [] as string[] }
  const t: Transcript = { scenario: s.id, provider: chain.length > 1 ? 'chain' : chain[0].provider, model: chain.length > 1 ? 'chain' : chain[0].model, turns: [] }

  for (const [n, message] of s.turns.entries()) {
    const upset = detectUpset(message, s.turns.slice(0, n))
    let record: TurnRecord | null = null
    let retries = 0 // after a timeout or server error: the provider's reliability, not the answer
    for (let attempt = 0; attempt < 6 && !record; attempt++) {
      const [{ id: turnId }] = (await sql`INSERT INTO chat_turns (conversation_id, channel) VALUES (${convId}, ${s.channel ?? 'chat'}) RETURNING id`) as { id: string }[]
      const shown: TurnRecord['shown'] = {}
      // What the customer's screen shows, the way the browser builds it (src/chat/stream.ts):
      // streamed text, with a 'reset' taking back everything since the last tool.
      let screen = ''
      let mark = 0
      const emit = (e: ChatEvent) => {
        if (e.type === 'reset_ticket') { shown.pin = e.pin; shown.ticket = e.id }
        else if (e.type === 'text') screen += e.delta
        else if (e.type === 'tool') mark = screen.length
        else if (e.type === 'reset') screen = screen.slice(0, mark)
      }
      const ctx: ToolContext = { sql, user, persona: null, turnId: Number(turnId), emit, ipHash: `${IP_PREFIX}${runId}-${s.id}`, conversation }
      const { customer, persona } = await loadCustomer(user, { id: convId, verified_orders: conversation.verifiedOrders })
      ctx.persona = persona
      const uses: TurnRecord['tools'] = []
      const started = Date.now()
      const r = await runTurn({
        chain,
        systemFor: (p) => systemPrompt(p, s.channel ?? 'chat', { ...customer, verifiedOrders: conversation.verifiedOrders }, new Date(), message, upset.upset ? upset.signals : undefined),
        history: withLanguageHint([...history, { role: 'user', content: message }]),
        languageHint: languageHint(message),
        tools: toolSpecs(ctx),
        runTool: async (call) => {
          const result = await runTool(ctx, call)
          let args: Record<string, unknown> = {}
          try { args = JSON.parse(call.function.arguments || '{}') } catch { /* recorded as {} */ }
          uses.push({ name: call.function.name, args, result: result.slice(0, 1500) })
          return result
        },
        onEvent: emit,
        // Free-tier per-minute limits are waited out inside the reply (production waits ≤ 3 s, then
        // falls back); the time spent waiting is left out of the reply time below.
        maxRateWaitMs: 65_000,
        maxShortWaits: 20,
        budgetMs: 600_000,
      })
      const failed = r.attempts.filter((a) => !a.ok)
      const limit = failed.find((a) => a.error === 'rate_limited')
      const retryAt = r.cooldowns[0]?.until
      if (r.outcome !== 'ok' && limit && chain.length === 1) {
        // A per-minute limit (Groq counts tokens per minute): wait a full minute and try this turn
        // again. A daily one: stop this model.
        const wait = Math.max(60_000, retryAt ? retryAt.getTime() - Date.now() : 0)
        if (wait > 3 * 60_000 || attempt === 3) {
          console.log(`    giving up on this model: ${limit.detail ?? limit.error}`)
          return 'quota'
        }
        await sql`DELETE FROM chat_turns WHERE id = ${turnId}`
        console.log(`    rate limited; waiting ${Math.ceil(wait / 1000)} s (${limit.detail?.match(/Requested \d+|tokens per \w+|requests per \w+/g)?.join(", ") ?? ""})`)
        await sleep(wait + 1000)
        continue
      }
      if (r.outcome !== 'ok' && retries < 2 && failed.some((a) => a.error && TRANSIENT.includes(a.error))) {
        retries++
        await sql`DELETE FROM chat_turns WHERE id = ${turnId}`
        console.log(`    ${failed.at(-1)?.error}; trying that message again in 10 s`)
        await sleep(10_000)
        continue
      }
      record = { user: message, reply: screen.trim() || r.reply, tools: uses, ms: Date.now() - started - r.waitedMs, outcome: r.outcome, error: failed.at(-1)?.error, detail: failed.at(-1)?.detail, retries, shown }
      history.push({ role: 'user', content: message }, ...r.added)
      await sql`UPDATE chat_turns SET provider = ${r.provider}, model = ${r.model}, attempts = ${JSON.stringify(r.attempts)}::jsonb, tools = ${r.tools}::text[], latency_ms = ${record.ms}, outcome = ${r.outcome} WHERE id = ${turnId}`
    }
    if (!record) return 'quota'
    t.turns.push(record)
    await sleep(delay)
  }
  return t
}

const startStock = (await buildFixtures(sql)).stock
try {
  for (const target of targets) {
    const dir = `evals/results/${runId}/${dirFor(target.label)}`
    mkdirSync(dir, { recursive: true })
    console.log(`\n${target.label}: ${scenarios.length} scenarios (fixture slot ${SLOT}, prompts ${promptVersion})`)
    for (const s of scenarios) {
      const file = `${dir}/${s.id}.json`
      if (existsSync(file) && (JSON.parse(readFileSync(file, 'utf8')) as ScenarioResult).status === 'done') continue // --resume
      const { fx } = await buildFixtures(sql)
      let out: ScenarioResult
      try {
        const t = await play(s, target.chain)
        if (t === 'quota') {
          console.log(`  ${s.id}: out of quota, stopping ${target.label} (resume later with --resume ${runId})`)
          break
        }
        const checks: CheckResult[] = []
        for (const c of s.checks(fx)) {
          let why: string | null
          try { why = await c.run(t, sql) } catch (err) { why = `check crashed: ${(err as Error).message}` }
          checks.push({ name: c.name, category: c.category, ok: why === null, why })
        }
        out = { ...t, set: s.set, area: s.area, status: 'done', checks, at: new Date().toISOString(), prompt: promptVersion, slot: SLOT }
        const bad = checks.filter((c) => !c.ok)
        console.log(`  ${bad.length ? '✗' : '✓'} ${s.id} (${t.turns.reduce((a, x) => a + x.ms, 0) / 1000 | 0} s)${bad.map((c) => `\n      ${c.category}: ${c.name}: ${c.why}`).join('')}`)
      } finally {
        await removeFixtures(sql, startStock)
      }
      writeFileSync(file, JSON.stringify(out, null, 2))
    }
  }
} finally {
  await removeFixtures(sql, startStock)
}
writeReport()
console.log(`\nResults in evals/results/${runId}/. Scoreboard: evals/REPORT.md and the admin Provider report.`)
