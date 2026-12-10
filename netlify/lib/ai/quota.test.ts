import { describe, expect, it } from 'vitest'
import { cooldownUntil, MIN_COOLDOWN_MS, nextPacificMidnight, parseDuration, suggestedWaitMs } from './quota.ts'

const now = new Date('2026-12-10T16:00:00Z') // 08:00 in California (PST, UTC-8)

describe('nextPacificMidnight', () => {
  it('is the coming midnight in California', () => {
    expect(nextPacificMidnight(now).toISOString()).toBe('2026-12-11T08:00:00.000Z')
    expect(nextPacificMidnight(new Date('2026-07-01T06:59:00Z')).toISOString()).toBe('2026-07-01T07:00:00.000Z') // PDT
  })
})

describe('parseDuration', () => {
  it('reads Groq-style durations', () => {
    expect(parseDuration('7.5s')).toBe(7500)
    expect(parseDuration('1h2m3s')).toBe(3_723_000)
    expect(parseDuration('12m')).toBe(720_000)
    expect(parseDuration('250ms')).toBe(250)
    expect(parseDuration('464.999999ms')).toBe(465)
    expect(parseDuration('soon')).toBeNull()
  })
})

describe('cooldownUntil', () => {
  const after = (d: Date) => d.getTime() - now.getTime()
  it('waits until midnight Pacific for a Gemini daily quota', () => {
    const body = '{"error":{"code":429,"details":[{"@type":"type.googleapis.com/google.rpc.QuotaFailure","violations":[{"quotaId": "GenerateRequestsPerDayPerProjectPerModel-FreeTier"}]},{"retryDelay": "41s"}]}}'
    expect(cooldownUntil(null, body, now).toISOString()).toBe('2026-12-11T08:00:00.000Z')
  })
  it('uses Gemini retryDelay for a per-minute quota, at least the minimum', () => {
    expect(after(cooldownUntil(null, '{"quotaId": "GenerateRequestsPerMinutePerProjectPerModel-FreeTier"}, {"retryDelay": "41s"}', now))).toBe(41_000)
    expect(after(cooldownUntil(null, '{"retryDelay": "3s"}', now))).toBe(MIN_COOLDOWN_MS)
  })
  it("reads Groq's 'try again in'", () => {
    expect(after(cooldownUntil(null, 'Rate limit reached on requests per day (RPD): Limit 1000. Please try again in 1h2m3s.', now))).toBe(3_723_000)
  })
  it("uses OpenRouter's reset header", () => {
    const h = new Headers({ 'x-ratelimit-reset': String(now.getTime() + 5 * 3_600_000) })
    expect(after(cooldownUntil(h, 'Rate limit exceeded: free-models-per-day', now))).toBe(5 * 3_600_000)
  })
  it("gives Groq's sub-second wait as is (the cooldown is still at least the minimum)", () => {
    const body = 'on tokens per minute (TPM): Limit 8000, Used 4710, Requested 3352. Please try again in 464.999999ms.'
    expect(suggestedWaitMs(null, body, now)).toBe(465)
    expect(after(cooldownUntil(null, body, now))).toBe(MIN_COOLDOWN_MS)
    expect(suggestedWaitMs(null, '{"quotaId": "GenerateRequestsPerDayPerProjectPerModel-FreeTier"}', now)).toBe('daily')
  })
  it('falls back to retry-after, then a minute', () => {
    expect(after(cooldownUntil(new Headers({ 'retry-after': '90' }), '', now))).toBe(90_000)
    expect(after(cooldownUntil(null, 'Too many requests', now))).toBe(60_000)
  })
})
