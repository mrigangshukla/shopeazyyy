import { describe, expect, it } from 'vitest'
import { emptyPersona, isSensitive, mergeLearned, parseLearned, personaSchema } from './persona.ts'

describe('mergeLearned', () => {
  it('adds new facts first, without duplicates, and keeps lists short', () => {
    const p = emptyPersona()
    p.shopping.favourite_colors = ['Black', 'Navy']
    const out = mergeLearned(p, { favourite_colors: ['navy', 'Olive'], sizes: { Tops: 'M' }, usual_budget: 1500 }, ['I need a jacket'])
    expect(out.shopping.favourite_colors).toEqual(['Navy', 'Olive', 'Black'])
    expect(out.shopping.sizes).toEqual({ tops: 'M' })
    expect(out.shopping.usual_budget).toBe(1500)
    expect(p.shopping.favourite_colors).toEqual(['Black', 'Navy'])
    const many = mergeLearned(p, { style_notes: Array.from({ length: 20 }, (_, i) => `note ${i}`) }, [])
    expect(many.shopping.style_notes).toHaveLength(6)
  })
  it('never keeps sensitive facts', () => {
    const out = mergeLearned(emptyPersona(), { style_notes: ['Shops for Diwali at the temple', 'Likes cotton'], past_issues: ['Asked about diabetes socks'] }, [])
    expect(out.shopping.style_notes).toEqual(['Likes cotton'])
    expect(out.support.past_issues).toEqual([])
    expect(isSensitive('prefers loose fits')).toBe(false)
  })
  it('sets the language from what the customer actually wrote', () => {
    expect(mergeLearned(emptyPersona(), {}, ['mera order kahan hai', 'kab tak aayega bhai', 'ok']).communication.language).toBe('hinglish')
    expect(mergeLearned(emptyPersona(), {}, ['Where is my order?', 'Thanks']).communication.language).toBe('english')
  })
  it('stays valid for the edit form schema', () => {
    const out = mergeLearned(emptyPersona(), { favourite_brands: ['Neem & Co.'], satisfaction: 'happy' }, ['hi'])
    expect(personaSchema.safeParse(out).success).toBe(true)
    expect(out.communication.preferred_channel).toBe('chat')
  })
})

describe('parseLearned', () => {
  it('reads JSON wrapped in fences or words, and rejects junk', () => {
    expect(parseLearned('Here you go:\n```json\n{"summary":"Asked about a jacket","favourite_colors":["Olive"]}\n```')).toEqual({ summary: 'Asked about a jacket', favourite_colors: ['Olive'] })
    expect(parseLearned('no json here')).toBeNull()
    expect(parseLearned('{"satisfaction":"furious"}')).toBeNull()
  })
})
