// A customer's persona: what Sylvie knows about them (see PersonaData). Used by the "What Sylvie
// knows about me" page (view, edit, clear) and by the job that learns from finished chats.
import { z } from 'zod'
import { detectLanguage } from './language.ts'
import type { PersonaData } from './seed/generate.ts'

export type { PersonaData }

// 160: seeded past issues run to about 130 characters.
const item = z.string().trim().min(1).max(160)
const list = (max: number) => z.array(item).max(max)

/** Limits keep the persona short: it goes into every Sylvie prompt. */
export const LIST_MAX = { colors: 8, categories: 8, brands: 8, notes: 6, issues: 6, flags: 4 }

export const personaSchema = z.object({
  shopping: z.object({
    sizes: z.record(z.string().trim().min(1).max(30), z.string().trim().min(1).max(20)).refine((s) => Object.keys(s).length <= 8, 'At most 8 sizes'),
    favourite_colors: list(LIST_MAX.colors),
    favourite_categories: list(LIST_MAX.categories),
    favourite_brands: list(LIST_MAX.brands),
    usual_budget: z.number().int().min(0).max(1_000_000),
    style_notes: list(LIST_MAX.notes),
    gifting: z.boolean(),
  }),
  communication: z.object({
    language: z.enum(['english', 'hinglish']),
    reply_length: z.enum(['short', 'detailed']),
    preferred_channel: z.enum(['chat', 'voice']),
  }),
  support: z.object({
    past_issues: list(LIST_MAX.issues),
    satisfaction: z.enum(['happy', 'neutral', 'unhappy']),
    frustration_flags: list(LIST_MAX.flags),
  }),
}) satisfies z.ZodType<PersonaData>

export function emptyPersona(): PersonaData {
  return {
    shopping: { sizes: {}, favourite_colors: [], favourite_categories: [], favourite_brands: [], usual_budget: 0, style_notes: [], gifting: false },
    communication: { language: 'english', reply_length: 'short', preferred_channel: 'chat' },
    support: { past_issues: [], satisfaction: 'neutral', frustration_flags: [] },
  }
}

// Sylvie never keeps these, even if a customer mentions them: health, religion, caste, politics,
// sexuality, money troubles and the like. A fact that touches one is dropped.
const SENSITIVE = /\b(health|medical|medicine|illness|disease|diabet\w*|pregnan\w*|disab\w*|therap\w*|mental|depress\w*|anxiety|religio\w*|hindu|muslim|christian|sikh|jain|church|temple|mosque|caste|dalit|brahmin|politic\w*|bjp|congress|vote\w*|sexual\w*|gay|lesbian|loan|debt|salary|income|password|aadhaar|pan card)\b/i

export const isSensitive = (fact: string) => SENSITIVE.test(fact)

/** What the model may suggest from one conversation. Everything is optional. */
export const learnedSchema = z.object({
  summary: z.string().trim().min(3).max(300).optional(),
  topic: z.string().trim().min(2).max(80).optional(),
  sizes: z.record(z.string(), z.string()).optional(),
  favourite_colors: z.array(z.string()).optional(),
  favourite_categories: z.array(z.string()).optional(),
  favourite_brands: z.array(z.string()).optional(),
  style_notes: z.array(z.string()).optional(),
  past_issues: z.array(z.string()).optional(),
  frustration_flags: z.array(z.string()).optional(),
  usual_budget: z.number().nullish(),
  gifting: z.boolean().nullish(),
  reply_length: z.enum(['short', 'detailed']).nullish(),
  satisfaction: z.enum(['happy', 'neutral', 'unhappy']).nullish(),
})
export type Learned = z.infer<typeof learnedSchema>

const clean = (s: string) => s.replace(/\s+/g, ' ').trim().slice(0, 160)

/** Adds new facts at the front (newest first), drops duplicates and sensitive ones, and caps the list. */
function addFacts(current: string[], incoming: string[] | undefined, max: number): string[] {
  const out: string[] = []
  // A fact mentioned again moves to the front but keeps the spelling it already had.
  const known = (f: string) => current.find((c) => c.toLowerCase() === f.toLowerCase()) ?? f
  for (const f of [...(incoming ?? []).map(clean).map(known), ...current]) {
    if (!f || isSensitive(f) || out.some((x) => x.toLowerCase() === f.toLowerCase())) continue
    out.push(f)
  }
  return out.slice(0, max)
}

/**
 * Folds what was learned from one conversation into the persona. `customerMessages` sets the
 * language deterministically (the model doesn't decide it).
 */
export function mergeLearned(persona: PersonaData, learned: Learned, customerMessages: string[]): PersonaData {
  const p = structuredClone(persona)
  const s = p.shopping
  for (const [k, v] of Object.entries(learned.sizes ?? {})) {
    const key = clean(k).toLowerCase().slice(0, 30)
    const val = clean(v).slice(0, 20)
    if (key && val && !isSensitive(key) && (key in s.sizes || Object.keys(s.sizes).length < 8)) s.sizes[key] = val
  }
  s.favourite_colors = addFacts(s.favourite_colors, learned.favourite_colors, LIST_MAX.colors)
  s.favourite_categories = addFacts(s.favourite_categories, learned.favourite_categories, LIST_MAX.categories)
  s.favourite_brands = addFacts(s.favourite_brands, learned.favourite_brands, LIST_MAX.brands)
  s.style_notes = addFacts(s.style_notes, learned.style_notes, LIST_MAX.notes)
  if (learned.usual_budget && learned.usual_budget > 0 && learned.usual_budget <= 1_000_000) s.usual_budget = Math.round(learned.usual_budget)
  if (typeof learned.gifting === 'boolean') s.gifting = learned.gifting || s.gifting
  p.support.past_issues = addFacts(p.support.past_issues, learned.past_issues, LIST_MAX.issues)
  p.support.frustration_flags = addFacts(p.support.frustration_flags, learned.frustration_flags, LIST_MAX.flags)
  if (learned.satisfaction) p.support.satisfaction = learned.satisfaction
  if (learned.reply_length) p.communication.reply_length = learned.reply_length

  // Language: what most of their messages in this chat were written in.
  const langs = customerMessages.map(detectLanguage)
  const latin = langs.filter((l) => l === 'english').length
  if (langs.length) p.communication.language = langs.length - latin > latin ? 'hinglish' : 'english'
  return p
}

/** Pulls the first JSON object out of a model reply (which may wrap it in ``` fences or words). */
export function parseLearned(reply: string): Learned | null {
  const start = reply.indexOf('{')
  const end = reply.lastIndexOf('}')
  if (start < 0 || end <= start) return null
  try {
    const r = learnedSchema.safeParse(JSON.parse(reply.slice(start, end + 1)))
    return r.success ? r.data : null
  } catch {
    return null
  }
}
