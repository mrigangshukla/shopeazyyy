import { describe, expect, it } from 'vitest'
import type { ChatEvent } from '../../../shared/chat.ts'
import { runTurn, STUCK_REPLY } from './agent.ts'
import { adaptMessages, callModel, ProviderError, type CallModel, type Message } from './client.ts'
import { buildChain, chainOptionsFrom } from './providers.ts'
import { sseData } from './sse.ts'

const chain = buildChain({}, { GEMINI_API_KEY: 'x', GROQ_API_KEY: 'x', OPENROUTER_API_KEY: 'x' })
const history: Message[] = [{ role: 'user', content: 'where is SEZ-200003?' }]
const toolCall = { id: 'c1', type: 'function' as const, function: { name: 'get_order', arguments: '{"order_id":"SEZ-200003"}' } }

function setup(call: CallModel, extra: Partial<Parameters<typeof runTurn>[0]> = {}) {
  const events: ChatEvent[] = []
  const ran: string[] = []
  const run = runTurn({
    chain, history, tools: [], call, systemFor: (p) => `system for ${p}`,
    onEvent: (e) => events.push(e),
    runTool: async (c) => { ran.push(c.function.name); return '{"status":"shipped"}' },
    ...extra,
  })
  return { run, events, ran }
}

describe('buildChain', () => {
  it('orders Gemini, then Groq, then OpenRouter and skips providers without a key', () => {
    expect(chain.map((c) => c.provider)).toEqual(['gemini', 'gemini', 'gemini', 'groq', 'openrouter'])
    expect(buildChain({}, { GROQ_API_KEY: 'x' }).map((c) => c.provider)).toEqual(['groq'])
    expect(buildChain({ force: 'openrouter' }, { GEMINI_API_KEY: 'x', OPENROUTER_API_KEY: 'x' }).map((c) => c.provider)).toEqual(['openrouter'])
  })
})

describe('chainOptionsFrom', () => {
  it('uses the admin switches, adds env ones, and ignores unknown providers', () => {
    expect(chainOptionsFrom({ force: 'groq', simulateDown: ['gemini', 'nope'] }, {})).toEqual({ force: 'groq', simulateDown: ['gemini'] })
    expect(chainOptionsFrom({ force: null, simulateDown: [] }, { AI_FORCE_PROVIDER: 'openrouter', AI_SIMULATE_DOWN: 'gemini' })).toEqual({ force: 'openrouter', simulateDown: ['gemini'] })
    expect(chainOptionsFrom(undefined, {})).toEqual({ force: undefined, simulateDown: [] })
  })
})

describe('runTurn', () => {
  it('repeats the language hint after a tool result in what it sends, but saves the result as it was', async () => {
    const sent: Message[][] = []
    let n = 0
    const { run } = setup(async (_entry, req) => {
      sent.push(req.messages)
      return n++ === 0 ? { content: '', toolCalls: [toolCall] } : { content: 'It has shipped!', toolCalls: [] }
    }, { languageHint: 'Reply in English.' })
    const r = await run
    expect(sent[0].at(-1)).toEqual(history[0]) // nothing to hint before a tool has run
    expect(sent[1].at(-1)).toMatchObject({ role: 'tool', content: '{"status":"shipped"}\n\n[Reply in English.]' })
    expect(r.added.find((m) => m.role === 'tool')?.content).toBe('{"status":"shipped"}')
  })

  it('runs tools and answers with the first provider when it works', async () => {
    let n = 0
    const { run, ran } = setup(async (entry, req) => {
      expect(req.messages[0]).toEqual({ role: 'system', content: `system for ${entry.provider}` })
      return n++ === 0 ? { content: '', toolCalls: [toolCall] } : { content: 'It has shipped!', toolCalls: [] }
    })
    const r = await run
    expect(r).toMatchObject({ outcome: 'ok', provider: 'gemini', model: 'gemini-3.5-flash', reply: 'It has shipped!', tools: ['get_order'], fallbackReason: null })
    expect(ran).toEqual(['get_order'])
    expect(r.added.map((m) => m.role)).toEqual(['assistant', 'tool', 'assistant'])
  })

  it('takes back text the model wrote alongside a tool call, and does not keep it', async () => {
    let n = 0
    const { run, events } = setup(async (_e, _req, opts) => {
      if (n++ === 0) {
        opts.onText?.("The user likes black. Let's call get_order.")
        return { content: "The user likes black. Let's call get_order.", toolCalls: [toolCall] }
      }
      opts.onText?.('It has shipped!')
      return { content: 'It has shipped!', toolCalls: [] }
    })
    const r = await run
    expect(events.map((e) => e.type)).toEqual(['text', 'reset', 'tool', 'text'])
    expect(r.added[0]).toMatchObject({ role: 'assistant', content: null })
    expect(r.reply).toBe('It has shipped!')
  })

  it('falls back to the next model on a rate limit and records why', async () => {
    const { run } = setup(async (entry) => {
      if (entry.provider === 'gemini') throw new ProviderError('rate_limited', 'HTTP 429', 429)
      return { content: `hi from ${entry.provider}`, toolCalls: [] }
    })
    const r = await run
    expect(r).toMatchObject({ outcome: 'ok', provider: 'groq', fallbackReason: 'gemini/gemini-3.5-flash: rate_limited' })
    expect(r.attempts.map((a) => [a.model, a.ok])).toEqual([['gemini-3.5-flash', false], ['gemini-3.5-flash-lite', false], ['gemini-3.1-flash-lite', false], ['openai/gpt-oss-120b', true]])
  })

  it('keeps the conversation going on the next provider after a mid-turn failure, and resets streamed text', async () => {
    let geminiCalls = 0
    const { run, events } = setup(async (entry, req, opts) => {
      if (entry.provider === 'gemini') {
        if (geminiCalls++ === 0) return { content: '', toolCalls: [toolCall] }
        opts.onText?.('Your ord')
        throw new ProviderError('timeout', 'stopped')
      }
      // Groq sees the tool result Gemini's step produced.
      expect(req.messages.some((m) => m.role === 'tool')).toBe(true)
      return { content: 'Shipped.', toolCalls: [] }
    })
    const r = await run
    expect(r).toMatchObject({ outcome: 'ok', provider: 'groq', reply: 'Shipped.' })
    expect(events.map((e) => e.type)).toEqual(['tool', 'text', 'reset', 'text', 'reset', 'text', 'reset']) // every Gemini model fails mid-reply
  })

  it('skips every model of a provider that is simulated down', async () => {
    const seen: string[] = []
    const { run } = setup(async (entry) => { seen.push(entry.model); return { content: 'ok', toolCalls: [] } }, { simulateDown: ['gemini'] })
    const r = await run
    expect(seen).toEqual(['openai/gpt-oss-120b'])
    expect(r.attempts[0]).toMatchObject({ provider: 'gemini', ok: false, error: 'simulated_quota' })
    expect(r.fallbackReason).toBe('gemini/gemini-3.5-flash: simulated_quota')
  })

  it('reports all_failed when every provider fails', async () => {
    const { run } = setup(async () => { throw new ProviderError('server_error', 'HTTP 503', 503) })
    const r = await run
    expect(r.outcome).toBe('all_failed')
    expect(r.attempts).toHaveLength(5)
  })

  it('stops calling tools after the step limit and still answers', async () => {
    const choices: (string | undefined)[] = []
    const { run } = setup(async (_e, req) => { choices.push(req.toolChoice); return { content: '', toolCalls: [toolCall] } }, { maxSteps: 3 })
    const r = await run
    expect(choices).toEqual(['auto', 'auto', 'none'])
    expect(r.reply).toBe(STUCK_REPLY)
  })

  it('skips a model that is still out of quota, without calling it', async () => {
    const called: string[] = []
    const { run } = setup(async (e) => { called.push(e.model); return { content: 'Hi!', toolCalls: [] } }, {
      coolingUntil: new Map([['gemini:gemini-3.5-flash', Date.now() + 60_000]]),
    })
    const r = await run
    expect(called).toEqual(['gemini-3.5-flash-lite'])
    expect(r.attempts[0]).toMatchObject({ model: 'gemini-3.5-flash', ok: false, error: 'cooling_down' })
    expect(r.cooldowns).toEqual([])
  })

  it('reports a new cooldown when a model runs out of quota', async () => {
    const until = new Date(Date.now() + 3_600_000)
    const { run } = setup(async (e) => {
      if (e.model === 'gemini-3.5-flash') throw new ProviderError('rate_limited', 'HTTP 429', 429, until)
      return { content: 'Hi!', toolCalls: [] }
    })
    const r = await run
    expect(r.model).toBe('gemini-3.5-flash-lite')
    expect(r.cooldowns).toEqual([{ provider: 'gemini', model: 'gemini-3.5-flash', until }])
  })

  it('waits out a short rate limit and asks the same model again', async () => {
    const called: string[] = []
    const slept: number[] = []
    const { run } = setup(async (e) => {
      called.push(e.model)
      if (called.length === 1) throw Object.assign(new ProviderError('rate_limited', 'HTTP 429', 429, new Date(Date.now() + 30_000)), { waitMs: 500 })
      return { content: 'Hi!', toolCalls: [] }
    }, { sleep: async (ms) => { slept.push(ms) } })
    const r = await run
    expect(called).toEqual(['gemini-3.5-flash', 'gemini-3.5-flash'])
    expect(slept).toEqual([750])
    expect(r.waitedMs).toBe(750)
    expect(r.cooldowns).toEqual([])
  })

  it('falls back instead of waiting long', async () => {
    const called: string[] = []
    const { run } = setup(async (e) => {
      called.push(e.model)
      if (called.length === 1) throw Object.assign(new ProviderError('rate_limited', 'HTTP 429', 429, new Date(Date.now() + 30_000)), { waitMs: 20_000 })
      return { content: 'Hi!', toolCalls: [] }
    }, { sleep: async () => { throw new Error('should not sleep') } })
    const r = await run
    expect(called).toEqual(['gemini-3.5-flash', 'gemini-3.5-flash-lite'])
    expect(r.cooldowns).toHaveLength(1)
  })

  it('gives up when the time budget is spent', async () => {
    let t = 0
    const { run } = setup(async () => { t += 30_000; throw new ProviderError('timeout', 'slow') }, { now: () => t, budgetMs: 50_000 })
    const r = await run
    expect(r.outcome).toBe('all_failed')
    expect(r.attempts).toHaveLength(2)
  })
})

describe('adaptMessages', () => {
  const msgs: Message[] = [{ role: 'assistant', content: null, tool_calls: [{ ...toolCall, extra_content: { google: { thought_signature: 'sig' } } }, toolCall] }]
  it('keeps Gemini signatures and adds the placeholder where one is missing', () => {
    const [m] = adaptMessages('gemini', msgs) as unknown as [{ tool_calls: { extra_content: unknown }[] }]
    expect(m.tool_calls.map((c) => c.extra_content)).toEqual([{ google: { thought_signature: 'sig' } }, { google: { thought_signature: 'skip_thought_signature_validator' } }])
  })
  it('strips Google extras for other providers', () => {
    const [m] = adaptMessages('groq', msgs) as unknown as [{ tool_calls: object[] }]
    expect(m.tool_calls.every((c) => !('extra_content' in c))).toBe(true)
  })
})

const sse = (text: string) => new Response(text, { status: 200 }).body!

describe('sseData', () => {
  it('yields data payloads split across chunks and ignores comments', async () => {
    const enc = new TextEncoder()
    const body = new ReadableStream<Uint8Array>({
      start(c) {
        for (const part of [': ping\n\ndata: {"a"', ':1}\n\nda', 'ta: [DONE]\n\n']) c.enqueue(enc.encode(part))
        c.close()
      },
    })
    const out: string[] = []
    for await (const d of sseData(body)) out.push(d)
    expect(out).toEqual(['{"a":1}', '[DONE]'])
  })
})

describe('callModel', () => {
  const env = { GEMINI_API_KEY: 'k', GROQ_API_KEY: 'k' }
  const req = { messages: history, tools: [] }
  it('assembles streamed text and tool-call pieces', async () => {
    const chunks = [
      { choices: [{ delta: { content: 'Let me ' } }] },
      { choices: [{ delta: { content: 'check.', tool_calls: [{ index: 0, id: 'c9', function: { name: 'get_', arguments: '{"order' } }] } }] },
      { choices: [{ delta: { tool_calls: [{ index: 0, function: { name: 'order', arguments: '_id":"X"}' } }] } }] },
    ]
    const fetchFn = (async () => new Response(sse(chunks.map((c) => `data: ${JSON.stringify(c)}\n\n`).join('') + 'data: [DONE]\n\n'))) as unknown as typeof fetch
    const texts: string[] = []
    const r = await callModel({ provider: 'groq', model: 'm' }, req, { env, fetchFn, onText: (d) => texts.push(d) })
    expect(r.content).toBe('Let me check.')
    expect(texts).toEqual(['Let me ', 'check.'])
    expect(r.toolCalls).toEqual([{ id: 'c9', type: 'function', function: { name: 'get_order', arguments: '{"order_id":"X"}' } }])
  })
  it('keeps whole Gemini tool calls with their signatures', async () => {
    const chunk = { choices: [{ delta: { tool_calls: [{ id: 'g1', function: { name: 'a', arguments: '{}' }, extra_content: { google: { thought_signature: 's' } } }, { id: 'g2', function: { name: 'b', arguments: '{}' } }] } }] }
    const fetchFn = (async () => new Response(sse(`data: ${JSON.stringify(chunk)}\n\ndata: [DONE]\n\n`))) as unknown as typeof fetch
    const r = await callModel({ provider: 'gemini', model: 'm' }, req, { env, fetchFn })
    expect(r.toolCalls.map((c) => [c.id, c.function.name, c.extra_content])).toEqual([['g1', 'a', { google: { thought_signature: 's' } }], ['g2', 'b', undefined]])
  })
  it('classifies HTTP errors, stream errors and empty replies', async () => {
    const respond = (r: Response) => (async () => r) as unknown as typeof fetch
    await expect(callModel({ provider: 'groq', model: 'm' }, req, { env, fetchFn: respond(new Response('slow down', { status: 429 })) })).rejects.toMatchObject({ reason: 'rate_limited' })
    await expect(callModel({ provider: 'groq', model: 'm' }, req, { env, fetchFn: respond(new Response(sse('data: {"error":{"message":"bad tool","code":400}}\n\n'))) })).rejects.toMatchObject({ reason: 'bad_request' })
    await expect(callModel({ provider: 'groq', model: 'm' }, req, { env, fetchFn: respond(new Response(sse('data: [DONE]\n\n'))) })).rejects.toMatchObject({ reason: 'empty' })
    await expect(callModel({ provider: 'openrouter', model: 'm' }, req, { env })).rejects.toMatchObject({ reason: 'auth' })
  })
  it('times out a silent provider', async () => {
    const fetchFn = (async (_u: string, init: RequestInit) => new Promise((_, reject) => init.signal!.addEventListener('abort', () => reject(new Error('aborted'))))) as unknown as typeof fetch
    await expect(callModel({ provider: 'groq', model: 'm' }, req, { env, fetchFn, idleMs: 20 })).rejects.toMatchObject({ reason: 'timeout' })
  })
})
