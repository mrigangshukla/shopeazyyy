// The AI providers Sylvie can use, in fallback order. All three speak the OpenAI chat-completions
// format, so one client covers them. Only models that passed a tool-calling check are listed.
// Free-tier limits are per model (Gemini 3.5 Flash: 20 requests a day; Groq: 8,000 tokens a
// minute), so each provider lists several models: more free capacity before falling back.

export type ProviderId = 'gemini' | 'groq' | 'openrouter'

export interface Provider {
  id: ProviderId
  label: string
  url: string
  keyEnv: string
  models: string[]
  /** Extra request fields, e.g. lower reasoning effort for faster replies. */
  params?: Record<string, unknown>
  headers?: Record<string, string>
}

export const PROVIDERS: Provider[] = [
  {
    id: 'gemini', label: 'Google Gemini', keyEnv: 'GEMINI_API_KEY',
    url: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
    models: ['gemini-3.5-flash', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'],
    params: { reasoning_effort: 'low' },
  },
  {
    id: 'groq', label: 'Groq', keyEnv: 'GROQ_API_KEY',
    url: 'https://api.groq.com/openai/v1/chat/completions',
    // gpt-oss-20b left out: it confirmed an exchange without a clear yes in the evals (safety bar is 100%).
    models: ['openai/gpt-oss-120b'],
    params: { reasoning_effort: 'low' },
  },
  {
    id: 'openrouter', label: 'OpenRouter', keyEnv: 'OPENROUTER_API_KEY',
    url: 'https://openrouter.ai/api/v1/chat/completions',
    models: ['nvidia/nemotron-3-ultra-550b-a55b:free'],
    headers: { 'HTTP-Referer': 'https://shopeazyyy.netlify.app', 'X-Title': 'ShopEazyyy' },
  },
]

export interface ChainEntry { provider: ProviderId; model: string }

export interface ChainOptions {
  /** Use only this provider (admin switch). */
  force?: ProviderId
  /** Pretend these providers are out of quota (admin switch, for demos). */
  simulateDown?: ProviderId[]
}

export const isProvider = (v: unknown): v is ProviderId => typeof v === 'string' && PROVIDERS.some((p) => p.id === v)

/** The switches from env vars (AI_FORCE_PROVIDER, AI_SIMULATE_DOWN), for local testing. */
export function chainOptionsFromEnv(env = process.env): ChainOptions {
  const ids = (v?: string) => (v ?? '').split(',').map((s) => s.trim()).filter(isProvider)
  return { force: ids(env.AI_FORCE_PROVIDER)[0], simulateDown: ids(env.AI_SIMULATE_DOWN) }
}

/** The admin page's switches (settings row 'ai'), plus any set in env vars. Unknown values are ignored. */
export function chainOptionsFrom(setting: unknown, env = process.env): ChainOptions {
  const fromEnv = chainOptionsFromEnv(env)
  const s = (setting && typeof setting === 'object' ? setting : {}) as { force?: unknown; simulateDown?: unknown }
  const down = Array.isArray(s.simulateDown) ? s.simulateDown.filter(isProvider) : []
  return { force: isProvider(s.force) ? s.force : fromEnv.force, simulateDown: [...new Set([...down, ...(fromEnv.simulateDown ?? [])])] }
}

/** Every provider/model to try, in order, skipping providers without a key. */
export function buildChain(opts: ChainOptions = {}, env = process.env): ChainEntry[] {
  return PROVIDERS
    .filter((p) => env[p.keyEnv] && (!opts.force || p.id === opts.force))
    .flatMap((p) => p.models.map((model) => ({ provider: p.id, model })))
}

export const providerById = (id: ProviderId) => PROVIDERS.find((p) => p.id === id)!
