import type { Variant } from '../../../shared/shop.ts'
import { sortSizes } from '../../../shared/size.ts'

export type Dim = 'color' | 'size' | 'option'
export type Selection = Partial<Record<Dim, string>>

/** The variant dimensions this product actually uses: sizes in wearing order (S, M, L; UK 6 … UK 10), others in first-seen order. */
export function dimensions(variants: Variant[]): { dim: Dim; values: string[] }[] {
  const out: { dim: Dim; values: string[] }[] = []
  for (const dim of ['color', 'size', 'option'] as const) {
    const seen = [...new Set(variants.map((v) => v[dim]).filter((x): x is string => Boolean(x)))]
    const values = dim === 'size' ? sortSizes(seen) : seen
    if (values.length) out.push({ dim, values })
  }
  return out
}

export function findVariant(variants: Variant[], sel: Selection): Variant | undefined {
  const dims = dimensions(variants).map((d) => d.dim)
  if (dims.some((d) => !sel[d])) return dims.length === 0 ? variants[0] : undefined
  return variants.find((v) => dims.every((d) => v[d] === sel[d]))
}

/** Can `value` be picked for `dim`, given the rest of the selection? (exists and has stock) */
export function isAvailable(variants: Variant[], sel: Selection, dim: Dim, value: string): boolean {
  return variants.some((v) => v[dim] === value && v.stock > 0 && (Object.keys(sel) as Dim[]).every((d) => d === dim || !sel[d] || v[d] === sel[d]))
}

/** Starting selection: the first in-stock variant, so the page opens on something you can buy. */
export function initialSelection(variants: Variant[]): Selection {
  const v = variants.find((x) => x.stock > 0) ?? variants[0]
  if (!v) return {}
  const sel: Selection = {}
  for (const { dim } of dimensions(variants)) sel[dim] = v[dim] ?? undefined
  // sizes are a deliberate choice: don't pre-pick one for clothes and shoes
  if (dimensions(variants).some((d) => d.dim === 'size')) delete sel.size
  return sel
}
