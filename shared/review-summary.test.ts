import { describe, expect, it } from 'vitest'
import { parseSummary, reviewsPrompt } from './review-summary.ts'

describe('parseSummary', () => {
  it('reads a summary, also inside a code fence, and strips markdown', () => {
    const s = parseSummary('```json\n{"line":"Buyers find it **soft** and long-lasting.","pros":["Soft cotton.","Holds colour"],"cons":[]}\n```')
    expect(s).toEqual({ line: 'Buyers find it soft and long-lasting.', pros: ['Soft cotton', 'Holds colour'], cons: [] })
  })
  it('defaults missing cons and rejects replies that are not summaries', () => {
    expect(parseSummary('{"line":"Buyers like the sound.","pros":["Clear sound"]}')?.cons).toEqual([])
    expect(parseSummary('Sorry, I cannot help with that.')).toBeNull()
    expect(parseSummary('{"line":"ok","pros":[]}')).toBeNull()
    expect(parseSummary('{"line":"Buyers like it a lot overall.","pros":["a","b","c","d"]}')).toBeNull()
  })
})

describe('reviewsPrompt', () => {
  it('lists reviews compactly and caps how many it sends', () => {
    const reviews = Array.from({ length: 50 }, (_, i) => ({ rating: 4, title: `T${i}`, body: 'Nice\n  and soft' }))
    const p = reviewsPrompt('Cotton Tee', reviews, 3)
    expect(p).toContain('Product: Cotton Tee\nReviews (50):')
    expect(p.split('\n').filter((l) => l.startsWith('- '))).toEqual(['- 4/5 "T0": Nice and soft', '- 4/5 "T1": Nice and soft', '- 4/5 "T2": Nice and soft'])
  })
})
