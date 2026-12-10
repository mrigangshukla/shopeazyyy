import { describe, expect, it } from 'vitest'
import { groqFirst, transcript } from './persona-job.ts'

describe('persona job', () => {
  it('tries Groq before the chat providers', () => {
    const chain = [{ provider: 'gemini', model: 'a' }, { provider: 'groq', model: 'b' }, { provider: 'openrouter', model: 'c' }] as const
    expect(groqFirst([...chain]).map((e) => e.provider)).toEqual(['groq', 'gemini', 'openrouter'])
  })
  it('keeps the newest part of a long chat', () => {
    const rows = Array.from({ length: 50 }, (_, i) => ({ role: i % 2 ? 'sylvie' : 'customer', content: `message ${i} ${'x'.repeat(100)}` }))
    const t = transcript(rows, 1000)
    expect(t.length).toBeLessThanOrEqual(1000)
    expect(t).toContain('message 49')
    expect(t).not.toContain('message 0 ')
    expect(t.split('\n')[0]).toMatch(/^(Customer|Sylvie): /)
  })
})
