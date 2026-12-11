// One streaming chat-completions call to one provider/model. Turns every way it can go wrong into
// a ProviderError with a short reason, so the agent can log it and move to the next provider.
import { providerById, type ChainEntry } from './providers.ts'
import { sseData } from './sse.ts'
import { cooldownUntil, suggestedWaitMs } from './quota.ts'

export interface ToolCall {
  id: string
  type: 'function'
  function: { name: string; arguments: string }
  /** Provider extras that must be sent back unchanged (Gemini's thought signature). */
  extra_content?: unknown
}

/** Image parts are only sent to Gemini (netlify/lib/ai/look.ts). */
export type ContentPart = { type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } }

export type Message =
  | { role: 'system'; content: string }
  | { role: 'user'; content: string | ContentPart[] }
  | { role: 'assistant'; content: string | null; tool_calls?: ToolCall[] }
  | { role: 'tool'; tool_call_id: string; content: string }

export interface ToolSpec { type: 'function'; function: { name: string; description: string; parameters: Record<string, unknown> } }

export interface ModelRequest { messages: Message[]; tools: ToolSpec[]; toolChoice?: 'auto' | 'none' }
export interface ModelReply { content: string; toolCalls: ToolCall[] }

export type FailReason = 'rate_limited' | 'auth' | 'bad_request' | 'server_error' | 'timeout' | 'network' | 'empty' | 'simulated_quota' | 'cooling_down'

export class ProviderError extends Error {
  reason: FailReason
  status?: number
  /** For rate limits: when this model may be tried again. */
  retryAt?: Date
  /** For rate limits: the wait the provider asked for, if it said (e.g. Groq's "try again in 465ms"). */
  waitMs?: number
  constructor(reason: FailReason, message: string, status?: number, retryAt?: Date) {
    super(message)
    this.reason = reason
    this.status = status
    this.retryAt = retryAt
  }
}

/** A failed response as a ProviderError; rate limits carry when to retry. */
function failure(status: number, message: string, headers: Headers | null, body: string): ProviderError {
  const reason = reasonForStatus(status)
  if (reason !== 'rate_limited') return new ProviderError(reason, message, status)
  const now = new Date()
  const e = new ProviderError(reason, message, status, cooldownUntil(headers, body, now))
  const wait = suggestedWaitMs(headers, body, now)
  if (typeof wait === 'number') e.waitMs = wait
  return e
}

export interface CallOptions {
  signal?: AbortSignal
  /** Give up if the provider sends nothing for this long (ms). */
  idleMs?: number
  onText?: (delta: string) => void
  env?: NodeJS.ProcessEnv
  fetchFn?: typeof fetch
}

export type CallModel = (entry: ChainEntry, req: ModelRequest, opts: CallOptions) => Promise<ModelReply>

export function reasonForStatus(status: number): FailReason {
  if (status === 429) return 'rate_limited'
  if (status === 401 || status === 403) return 'auth'
  if (status >= 500) return 'server_error'
  return 'bad_request'
}

/**
 * Gemini needs its thought signature back on every tool call; calls made by another provider get
 * Google's documented placeholder. Other providers get the calls without Google's extras.
 */
export function adaptMessages(provider: ChainEntry['provider'], messages: Message[]): Message[] {
  return messages.map((m) => {
    if (m.role !== 'assistant' || !m.tool_calls?.length) return m
    const tool_calls = m.tool_calls.map(({ extra_content, ...call }) =>
      provider === 'gemini' ? { ...call, extra_content: extra_content ?? { google: { thought_signature: 'skip_thought_signature_validator' } } } : call,
    )
    return { ...m, tool_calls }
  })
}

interface Delta {
  content?: string | null
  tool_calls?: { index?: number; id?: string; function?: { name?: string; arguments?: string }; extra_content?: unknown }[]
}

export const callModel: CallModel = async (entry, req, opts) => {
  const p = providerById(entry.provider)
  const env = opts.env ?? process.env
  const key = env[p.keyEnv]
  if (!key) throw new ProviderError('auth', `${p.keyEnv} is not set`)

  // Abort if the caller's budget runs out or the provider goes quiet for idleMs.
  const ctl = new AbortController()
  let timedOut = false
  let idle: ReturnType<typeof setTimeout> | undefined
  const poke = () => {
    clearTimeout(idle)
    idle = setTimeout(() => { timedOut = true; ctl.abort() }, opts.idleMs ?? 12_000)
  }
  const onOuterAbort = () => { timedOut = true; ctl.abort() }
  opts.signal?.addEventListener('abort', onOuterAbort)
  poke()

  try {
    let res: Response
    try {
      res = await (opts.fetchFn ?? fetch)(p.url, {
        method: 'POST',
        signal: ctl.signal,
        headers: { 'content-type': 'application/json', authorization: `Bearer ${key}`, ...p.headers },
        body: JSON.stringify({
          model: entry.model,
          messages: adaptMessages(entry.provider, req.messages),
          ...(req.tools.length ? { tools: req.tools, tool_choice: req.toolChoice ?? 'auto' } : {}),
          stream: true,
          ...p.params,
        }),
      })
    } catch (err) {
      throw timedOut ? new ProviderError('timeout', 'No response in time') : new ProviderError('network', (err as Error).message)
    }
    if (!res.ok || !res.body) {
      const text = await res.text().catch(() => '')
      throw failure(res.status, `HTTP ${res.status}: ${text.slice(0, 300)}`, res.headers, text)
    }

    let content = ''
    const calls: ToolCall[] = []
    try {
      for await (const data of sseData(res.body)) {
        poke()
        if (data === '[DONE]') break
        let chunk: { choices?: { delta?: Delta }[]; error?: { message?: string; code?: number | string } }
        try {
          chunk = JSON.parse(data)
        } catch {
          continue
        }
        if (chunk.error) {
          const code = Number(chunk.error.code)
          const message = `Stream error: ${String(chunk.error.message).slice(0, 300)}`
          throw Number.isFinite(code) ? failure(code, message, null, data) : new ProviderError('server_error', message)
        }
        const delta = chunk.choices?.[0]?.delta
        if (!delta) continue
        if (delta.content) {
          content += delta.content
          opts.onText?.(delta.content)
        }
        delta.tool_calls?.forEach((t) => {
          // Gemini sends each call whole, without an index; the others stream pieces by index.
          const i = t.index ?? calls.length
          const call = (calls[i] ??= { id: '', type: 'function', function: { name: '', arguments: '' } })
          if (t.id) call.id = t.id
          if (t.function?.name) call.function.name += t.function.name
          if (t.function?.arguments) call.function.arguments += t.function.arguments
          if (t.extra_content) call.extra_content = t.extra_content
        })
      }
    } catch (err) {
      if (err instanceof ProviderError) throw err
      throw timedOut ? new ProviderError('timeout', 'The reply stopped arriving') : new ProviderError('network', (err as Error).message)
    }

    const toolCalls = calls.filter(Boolean).map((c, i) => ({ ...c, id: c.id || `call_${Date.now().toString(36)}_${i}` }))
    if (!content.trim() && !toolCalls.length) throw new ProviderError('empty', 'Empty reply')
    return { content, toolCalls }
  } finally {
    clearTimeout(idle)
    opts.signal?.removeEventListener('abort', onOuterAbort)
  }
}
