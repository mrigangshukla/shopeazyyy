// One customer message → Sylvie's reply. Calls the model, runs the tools it asks for, and repeats
// until it answers in words. If a provider fails (quota, error, timeout, silence), the same
// conversation moves on to the next provider/model in the chain and the switch is recorded.
import type { ChatEvent } from '../../../shared/chat.ts'
import { callModel as realCall, ProviderError, type CallModel, type FailReason, type Message, type ModelReply, type ToolCall, type ToolSpec } from './client.ts'
import type { ChainEntry, ProviderId } from './providers.ts'
import { modelKey } from './quota.ts'

export interface Attempt { provider: ProviderId; model: string; ok: boolean; error?: FailReason; detail?: string; ms: number }

export interface TurnInput {
  chain: ChainEntry[]
  simulateDown?: ProviderId[]
  /** The system prompt for a provider: shared base + that provider's overlay + this customer. */
  systemFor: (provider: ProviderId) => string
  /** Earlier messages of the conversation plus the new customer message (no system message). */
  history: Message[]
  tools: ToolSpec[]
  runTool: (call: ToolCall) => Promise<string>
  onEvent: (e: ChatEvent) => void
  /**
   * "Reply in English." etc.: added to the latest tool result in the copy sent to the model (never
   * saved), because after a tool call small models drift back to the conversation's earlier language.
   */
  languageHint?: string
  call?: CallModel
  /** Models still out of quota (provider:model → epoch ms): skipped without a request. */
  coolingUntil?: Map<string, number>
  /** Whole reply must finish within this (Netlify's limit is 60 s). */
  budgetMs?: number
  /** Move on if a provider is silent this long. */
  idleMs?: number
  maxSteps?: number
  /** A rate limit asking to wait at most this long is waited out on the same model (Groq's per-minute token limit). */
  maxRateWaitMs?: number
  /** How many such waits one reply may take (default 3). */
  maxShortWaits?: number
  now?: () => number
  sleep?: (ms: number) => Promise<void>
}

export interface TurnResult {
  outcome: 'ok' | 'all_failed'
  provider: ProviderId | null
  model: string | null
  attempts: Attempt[]
  /** Models that ran out of quota during this turn, to skip until then. */
  cooldowns: { provider: ProviderId; model: string; until: Date }[]
  fallbackReason: string | null
  tools: string[]
  /** Messages to save: assistant tool calls, tool results and the final reply. */
  added: Message[]
  reply: string
  /** Time spent waiting out short rate limits (included in the reply time). */
  waitedMs: number
}

/** `added` with the language hint on its last message if that is a tool result (a copy; `added` is saved as it is). */
export function hinted(added: Message[], hint: string | undefined): Message[] {
  const lastMsg = added.at(-1)
  if (!hint || lastMsg?.role !== 'tool' || typeof lastMsg.content !== 'string') return added
  return [...added.slice(0, -1), { ...lastMsg, content: `${lastMsg.content}

[${hint}]` }]
}

export const STUCK_REPLY = "Sorry, I couldn't finish that one. Could you ask me again, maybe in a different way?"

export async function runTurn(input: TurnInput): Promise<TurnResult> {
  const call = input.call ?? realCall
  const now = input.now ?? Date.now
  const started = now()
  const budget = input.budgetMs ?? 50_000
  const maxSteps = input.maxSteps ?? 6
  const attempts: Attempt[] = []
  const cooldowns: TurnResult['cooldowns'] = []
  const cooling = new Map(input.coolingUntil ?? [])
  const added: Message[] = []
  const tools: string[] = []
  const dead = new Set<ProviderId>()
  let fallbackReason: string | null = null
  let idx = 0
  let waitedMs = 0
  let shortWaits = 0
  const maxRateWait = input.maxRateWaitMs ?? 3_000
  const sleep = input.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)))

  const result = (outcome: TurnResult['outcome'], entry: ChainEntry | null, reply: string): TurnResult => ({
    outcome, provider: entry?.provider ?? null, model: entry?.model ?? null, attempts, cooldowns, fallbackReason, tools, added, reply, waitedMs,
  })

  for (let step = 0; step < maxSteps; step++) {
    const last = step === maxSteps - 1
    let reply: ModelReply | null = null
    let entry: ChainEntry | null = null

    while (!reply && idx < input.chain.length) {
      entry = input.chain[idx]
      if (dead.has(entry.provider)) { idx++; continue }
      const remaining = budget - (now() - started)
      if (remaining < 2_000) return result('all_failed', null, '')
      const t0 = now()
      let streamed = false
      try {
        const until = cooling.get(modelKey(entry)) ?? 0
        if (until > now()) throw new ProviderError('cooling_down', `Out of quota until ${new Date(until).toISOString()}; skipped`)
        if (input.simulateDown?.includes(entry.provider)) throw new ProviderError('simulated_quota', 'Simulated: quota exhausted (admin switch)')
        reply = await call(
          entry,
          { messages: [{ role: 'system', content: input.systemFor(entry.provider) }, ...input.history, ...hinted(added, input.languageHint)], tools: input.tools, toolChoice: last ? 'none' : 'auto' },
          {
            idleMs: Math.min(input.idleMs ?? 12_000, remaining),
            signal: AbortSignal.timeout(remaining),
            onText: (delta) => { streamed = true; input.onEvent({ type: 'text', delta }) },
          },
        )
        attempts.push({ provider: entry.provider, model: entry.model, ok: true, ms: now() - t0 })
      } catch (err) {
        const e = err instanceof ProviderError ? err : new ProviderError('server_error', String((err as Error)?.message ?? err))
        attempts.push({ provider: entry.provider, model: entry.model, ok: false, error: e.reason, detail: e.message.slice(0, 300), ms: now() - t0 })
        if (streamed) input.onEvent({ type: 'reset' })
        // A short rate limit (Groq's tokens-per-minute window): wait it out and ask the same model again.
        if (e.reason === 'rate_limited' && e.waitMs !== undefined && e.waitMs <= maxRateWait && shortWaits < (input.maxShortWaits ?? 3) && budget - (now() - started) > e.waitMs + 5_000) {
          // Each further wait a second longer: the provider's estimate leaves out the reply's own tokens.
          const pause = e.waitMs + 250 + 1_000 * shortWaits
          shortWaits++
          await sleep(pause)
          waitedMs += pause
          continue
        }
        if (e.retryAt) {
          cooling.set(modelKey(entry), e.retryAt.getTime())
          cooldowns.push({ provider: entry.provider, model: entry.model, until: e.retryAt })
        }
        fallbackReason ??= `${entry.provider}/${entry.model}: ${e.reason}`
        // A missing key or a (simulated) empty quota affects every model of that provider.
        if (e.reason === 'auth' || e.reason === 'simulated_quota') dead.add(entry.provider)
        idx++
      }
    }
    if (!reply || !entry) return result('all_failed', null, '')

    if (!reply.toolCalls.length || last) {
      const text = reply.content.trim() || STUCK_REPLY
      added.push({ role: 'assistant', content: text })
      return result('ok', entry, text)
    }

    // Text written alongside tool calls is the model thinking aloud ("the user likes black, let's
    // call add_to_cart…"): take back what was streamed, and don't keep it, so the customer only
    // ever sees the final reply.
    if (reply.content.trim()) input.onEvent({ type: 'reset' })
    added.push({ role: 'assistant', content: null, tool_calls: reply.toolCalls })
    for (const tc of reply.toolCalls) {
      input.onEvent({ type: 'tool', name: tc.function.name })
      tools.push(tc.function.name)
      added.push({ role: 'tool', tool_call_id: tc.id, content: await input.runTool(tc) })
    }
  }
  return result('all_failed', null, '') // unreachable: the last step always returns
}
