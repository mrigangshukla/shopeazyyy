// "Your size" advice: the customer's usual size for this kind of product (from what they bought
// before, else what Sylvie knows about them), moved one size if reviews say it runs small or large.
export type Fit = { runs_small: number; true_to_size: number; runs_large: number }

export interface SizeAdvice {
  /** The size to pick. */
  size: string
  /** What they usually buy. */
  usual: string
  /** One sentence for the product page and for Sylvie. */
  reason: string
}

const SIZE_ORDER = ['XS', 'S', 'M', 'L', 'XL', 'XXL']

/** Size labels in wearing order: S < M < L, UK 7 < UK 10, 28 < 32; others (Paperback) last. */
export function sortSizes(sizes: string[]): string[] {
  const key = (s: string) => {
    const i = SIZE_ORDER.indexOf(s)
    if (i >= 0) return [0, i, s] as const
    const n = parseFloat(s.replace(/[^\d.]/g, ''))
    return Number.isFinite(n) ? ([1, n, s] as const) : ([2, 0, s] as const)
  }
  return [...new Set(sizes)].sort((a, b) => {
    const [ga, na, sa] = key(a)
    const [gb, nb, sb] = key(b)
    return ga - gb || na - nb || sa.localeCompare(sb)
  })
}

/** Which way reviews lean, if clearly (at least 3 fit votes, and half of them agreeing). */
export function fitLean(fit: Fit): 'small' | 'large' | 'true' | null {
  const total = fit.runs_small + fit.true_to_size + fit.runs_large
  if (total < 3) return null
  const [top, n] = ([['small', fit.runs_small], ['true', fit.true_to_size], ['large', fit.runs_large]] as const).reduce((a, b) => (b[1] > a[1] ? b : a))
  return n / total >= 0.5 ? top : null
}

/**
 * `bought`: sizes of earlier purchases in the same category (any order); `known`: sizes from the
 * customer's profile ({ shoes: 'UK 9' }). Null when there's no usual size that this product comes in.
 */
export function adviseSize(productSizes: string[], fit: Fit, bought: string[], known: string[]): SizeAdvice | null {
  const sizes = sortSizes(productSizes)
  const counts = new Map<string, number>()
  for (const s of bought) if (sizes.includes(s)) counts.set(s, (counts.get(s) ?? 0) + 1)
  const usual = [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? known.find((s) => sizes.includes(s))
  if (!usual) return null
  const i = sizes.indexOf(usual)
  const lean = fitLean(fit)
  if (lean === 'small' && sizes[i + 1]) return { size: sizes[i + 1], usual, reason: `Reviews say it runs small, so ${sizes[i + 1]} rather than your usual ${usual}.` }
  if (lean === 'large' && i > 0) return { size: sizes[i - 1], usual, reason: `Reviews say it runs large, so ${sizes[i - 1]} rather than your usual ${usual}.` }
  const why = lean === 'true' ? 'reviews say it fits true to size' : lean ? `reviews say it runs ${lean}, but it doesn't come in a size ${lean === 'small' ? 'up' : 'down'}` : 'there are few fit notes in reviews yet'
  return { size: usual, usual, reason: `Your usual ${usual} should fit: ${why}.` }
}
