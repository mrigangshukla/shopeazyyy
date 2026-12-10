// When a model says "out of quota", how long to leave it alone. Without this every reply would try
// Gemini 3.5 Flash first (20 free requests a day), wait for the refusal and only then fall back.
// The chain skips a model until its time is up (chat.ts keeps the times in model_status).

/** Shortest and longest pause; per-minute limits get at least this, unknown 429s exactly this. */
export const MIN_COOLDOWN_MS = 30_000
export const DEFAULT_COOLDOWN_MS = 60_000
const MAX_COOLDOWN_MS = 26 * 3_600_000

/** The next midnight in California, when Google's free daily quotas reset. */
export function nextPacificMidnight(now: Date): Date {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' })
      .formatToParts(now).map((p) => [p.type, Number(p.value)]),
  ) as Record<string, number>
  const sinceMidnight = ((parts.hour * 60 + parts.minute) * 60 + parts.second) * 1000 + now.getUTCMilliseconds()
  return new Date(now.getTime() - sinceMidnight + 86_400_000)
}

/** "1h2m3.5s", "7.5s", "41s", "250ms" → milliseconds. */
export function parseDuration(s: string): number | null {
  const m = s.trim().match(/^(?:(\d+)h)?(?:(\d+)m(?!s))?(?:(\d+(?:\.\d+)?)s)?(?:(\d+(?:\.\d+)?)ms)?$/)
  if (!m || !m.slice(1).some(Boolean)) return null
  return Math.ceil(((Number(m[1] ?? 0) * 60 + Number(m[2] ?? 0)) * 60 + Number(m[3] ?? 0)) * 1000 + Number(m[4] ?? 0))
}

/**
 * When a rate-limited model may be tried again, from the response's headers and body.
 * - Gemini: a QuotaFailure naming a *PerDay* quota → next Pacific midnight; else its RetryInfo delay.
 * - Groq: "Please try again in 1h2m3s" (also the retry-after header).
 * - OpenRouter: x-ratelimit-reset (epoch ms), e.g. its free-models-per-day limit.
 */
export function cooldownUntil(headers: Headers | null, body: string, now: Date): Date {
  const wait = suggestedWaitMs(headers, body, now)
  if (wait === 'daily') return nextPacificMidnight(now)
  return new Date(now.getTime() + Math.min(MAX_COOLDOWN_MS, Math.max(MIN_COOLDOWN_MS, wait ?? DEFAULT_COOLDOWN_MS)))
}

/** How long the provider asked us to wait (ms), 'daily' for a used-up daily quota, or null if it didn't say. */
export function suggestedWaitMs(headers: Headers | null, body: string, now: Date): number | 'daily' | null {
  if (/quotaId"?\s*:\s*"[^"]*PerDay/i.test(body)) return 'daily'
  const reset = Number(headers?.get('x-ratelimit-reset'))
  if (Number.isFinite(reset) && reset > now.getTime()) return reset - now.getTime()
  const tryAgain = body.match(/try again in ((?:\d+h)?(?:\d+m(?!s))?(?:\d+(?:\.\d+)?s)?(?:\d+(?:\.\d+)?ms)?)/i)?.[1]
  const fromText = tryAgain ? parseDuration(tryAgain) : null
  if (fromText !== null) return fromText
  const retryDelay = body.match(/retryDelay"?\s*:\s*"([\d.]+)s"/)?.[1]
  if (retryDelay) return Number(retryDelay) * 1000
  const retryAfter = Number(headers?.get('retry-after'))
  if (Number.isFinite(retryAfter) && retryAfter > 0) return retryAfter * 1000
  return null
}

export const modelKey = (e: { provider: string; model: string }) => `${e.provider}:${e.model}`

export interface CoolingRow { provider: string; model: string; until: string }
/** model_status rows still in the future → the map runTurn takes. */
export const coolingMap = (rows: CoolingRow[]) => new Map(rows.map((r) => [modelKey(r), new Date(r.until).getTime()]))
