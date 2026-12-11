// "Customers say…": a short summary of a product's reviews, written by a model and checked here
// before it is shown. Made by netlify/lib/review-summary-job.ts and scripts/summarise-reviews.ts.
import { z } from 'zod'

/** Products with fewer reviews than this get no summary (there's too little to sum up). */
export const MIN_REVIEWS = 5

export interface ReviewSummary {
  /** One sentence, e.g. "Buyers love the soft cotton and say it holds up after many washes." */
  line: string
  /** Two or three things buyers like, a few words each. */
  pros: string[]
  /** Up to two complaints; empty when there are none worth mentioning. */
  cons: string[]
}

const schema = z.object({
  line: z.string().trim().min(10).max(200),
  pros: z.array(z.string().trim().min(2).max(60)).min(1).max(3),
  cons: z.array(z.string().trim().min(2).max(60)).max(2).default([]),
})

export const SUMMARY_INSTRUCTIONS = `You summarise customer reviews of one product for an Indian online shop.
Reply with ONLY a JSON object, no other text:
{"line": "one plain sentence, at most 25 words, what buyers think overall", "pros": ["2 or 3 things buyers like, 2-6 words each"], "cons": ["0 to 2 complaints that several buyers share, 2-6 words each"]}
Rules: English only, even when reviews are in Hinglish. Only what the reviews say; nothing about price unless reviewers mention it. No star counts, names or quotes. Leave "cons" empty if complaints are rare or vague. Don't mention sizing or fit: the shop shows that separately.`

/** The reviews as model input, newest first, trimmed to keep the request small. */
export function reviewsPrompt(name: string, reviews: { rating: number; title: string; body: string }[], max = 40): string {
  const lines = reviews.slice(0, max).map((r) => `- ${r.rating}/5 "${r.title.replace(/\s+/g, ' ').slice(0, 60)}": ${r.body.replace(/\s+/g, ' ').slice(0, 220)}`)
  return `Product: ${name}\nReviews (${reviews.length}):\n${lines.join('\n')}`
}

/** The model's reply as a summary, or null if it isn't one (code fences and extra text are tolerated). */
export function parseSummary(reply: string): ReviewSummary | null {
  const start = reply.indexOf('{')
  const end = reply.lastIndexOf('}')
  if (start < 0 || end <= start) return null
  try {
    const r = schema.safeParse(JSON.parse(reply.slice(start, end + 1)))
    if (!r.success) return null
    const clean = (s: string) => s.replace(/[*_#`]/g, '').replace(/\.$/, '')
    return { line: r.data.line.replace(/[*_#`]/g, ''), pros: r.data.pros.map(clean), cons: r.data.cons.map(clean) }
  } catch {
    return null
  }
}
