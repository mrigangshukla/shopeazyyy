// Shop types and rules shared by the API and the pages.
import { z } from 'zod'
import type { ReviewSummary } from './review-summary.ts'
import type { SizeAdvice } from './size.ts'
import { deliveryFee } from './orders.ts'

// ---------- API shapes ----------

export interface ProductCard {
  id: string; slug: string; name: string; brand: string; type: string; categoryId: string
  price: number; mrp: number; image: string; rating: number; reviewCount: number
  inStock: boolean; colors: string[]; sellerName: string; createdAt: string
}

export interface Variant { id: string; color: string | null; size: string | null; option: string | null; price: number; stock: number }

export interface Review { id: string; author: string; rating: number; title: string; body: string; fit: string | null; verified: boolean; createdAt: string; images: string[] }

export interface ProductDetail extends ProductCard {
  description: string; optionLabel: string | null; tags: string[]; images: string[]
  returnable: boolean; categoryName: string
  seller: { id: string; slug: string; name: string; city: string; rating: number; isSeed: boolean }
  variants: Variant[]
  ratingBreakdown: Record<1 | 2 | 3 | 4 | 5, number>
  fit: { runs_small: number; true_to_size: number; runs_large: number }
  reviews: Review[]
  /** "Customers say…", summarised from `count` reviews; null when there are too few. */
  reviewSummary: (ReviewSummary & { count: number }) | null
  /** Signed-in customers only: which size to pick and why. */
  sizeAdvice: SizeAdvice | null
  /** "You might also like": the same kind of thing first, then popular ones from the same category. */
  similar: ProductCard[]
}

export interface Facets { colors: string[]; sizes: string[]; /** id is the shop's slug */ sellers: { id: string; name: string }[]; price: { min: number; max: number } }
export interface ProductList { items: ProductCard[]; total: number; page: number; pages: number; facets: Facets }

export interface CartLine {
  variantId: string; productId: string; slug: string; name: string; image: string; variantLabel: string
  unitPrice: number; mrp: number; qty: number; stock: number; sellerName: string
}

export interface Address { id: string; fullName: string; phone: string; line1: string; line2: string | null; city: string; state: string; pincode: string; isDefault: boolean }

// ---------- listing filters ----------

export const SORTS = {
  popular: 'Most popular',
  rating: 'Top rated',
  new: 'Newest',
  price_asc: 'Price: low to high',
  price_desc: 'Price: high to low',
  discount: 'Biggest discount',
} as const
export type Sort = keyof typeof SORTS

export const PAGE_SIZE = 24

export interface Filters {
  category?: string; q?: string; min?: number; max?: number; colors: string[]; sizes: string[]
  rating?: number; seller?: string; inStock: boolean; sort: Sort; page: number
}

const int = (v: string | null) => {
  if (v === null || v.trim() === '') return undefined
  const n = Number(v)
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : undefined
}
const list = (v: string | null) => (v ? v.split(',').map((s) => s.trim()).filter(Boolean).slice(0, 20) : [])

export function parseFilters(p: URLSearchParams): Filters {
  const sort = p.get('sort')
  const rating = int(p.get('rating'))
  return {
    category: p.get('category') || undefined,
    q: p.get('q')?.trim().slice(0, 80) || undefined,
    min: int(p.get('min')),
    max: int(p.get('max')),
    colors: list(p.get('color')),
    sizes: list(p.get('size')),
    rating: rating && rating >= 1 && rating <= 5 ? rating : undefined,
    seller: p.get('seller') || undefined,
    inStock: p.get('instock') === '1',
    sort: sort && sort in SORTS ? (sort as Sort) : 'popular',
    page: Math.max(1, int(p.get('page')) ?? 1),
  }
}

/** Inverse of parseFilters: only non-default values, so URLs stay short and shareable. */
export function filtersToParams(f: Partial<Filters>): URLSearchParams {
  const p = new URLSearchParams()
  if (f.category) p.set('category', f.category)
  if (f.q) p.set('q', f.q)
  if (f.min !== undefined) p.set('min', String(f.min))
  if (f.max !== undefined) p.set('max', String(f.max))
  if (f.colors?.length) p.set('color', f.colors.join(','))
  if (f.sizes?.length) p.set('size', f.sizes.join(','))
  if (f.rating) p.set('rating', String(f.rating))
  if (f.seller) p.set('seller', f.seller)
  if (f.inStock) p.set('instock', '1')
  if (f.sort && f.sort !== 'popular') p.set('sort', f.sort)
  if (f.page && f.page > 1) p.set('page', String(f.page))
  return p
}

// ---------- money ----------

export const discountPercent = (price: number, mrp: number) => (mrp > price ? Math.round(((mrp - price) / mrp) * 100) : 0)

export function cartTotals(lines: { unitPrice: number; qty: number; mrp?: number }[]) {
  const subtotal = lines.reduce((s, l) => s + l.unitPrice * l.qty, 0)
  const mrpTotal = lines.reduce((s, l) => s + (l.mrp ?? l.unitPrice) * l.qty, 0)
  const fee = lines.length ? deliveryFee(subtotal) : 0
  return { subtotal, savings: mrpTotal - subtotal, deliveryFee: fee, total: subtotal + fee, items: lines.reduce((s, l) => s + l.qty, 0) }
}

export const MAX_QTY = 10
export const HOLD_MINUTES = 10

export function variantLabel(v: { color: string | null; size: string | null; option: string | null }): string {
  return [v.color, v.size, v.option].filter(Boolean).join(' / ') || 'Standard'
}

// ---------- addresses ----------

export const INDIAN_STATES = [
  'Andaman and Nicobar Islands', 'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chandigarh', 'Chhattisgarh',
  'Dadra and Nagar Haveli and Daman and Diu', 'Delhi', 'Goa', 'Gujarat', 'Haryana', 'Himachal Pradesh', 'Jammu and Kashmir',
  'Jharkhand', 'Karnataka', 'Kerala', 'Ladakh', 'Lakshadweep', 'Madhya Pradesh', 'Maharashtra', 'Manipur', 'Meghalaya',
  'Mizoram', 'Nagaland', 'Odisha', 'Puducherry', 'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana', 'Tripura',
  'Uttar Pradesh', 'Uttarakhand', 'West Bengal',
] as const

export const addressSchema = z.object({
  fullName: z.string().trim().min(2, 'Enter the full name').max(60),
  phone: z.string().trim().transform((v) => v.replace(/[\s-]/g, '').replace(/^\+91/, '')).refine((v) => /^[6-9]\d{9}$/.test(v), 'Enter a 10-digit Indian mobile number'),
  line1: z.string().trim().min(3, 'Enter the house number and street').max(120),
  line2: z.string().trim().max(120).optional().transform((v) => v || null),
  city: z.string().trim().min(2, 'Enter the city').max(60),
  state: z.enum(INDIAN_STATES, { message: 'Choose a state' }),
  pincode: z.string().trim().regex(/^[1-9]\d{5}$/, 'Enter a 6-digit PIN code'),
  isDefault: z.boolean().optional().default(false),
})
export type AddressInput = z.infer<typeof addressSchema>

// ---------- checkout ----------

export const PAYMENT_METHODS = { upi: 'UPI', card: 'Card', cod: 'Cash on delivery' } as const
export type PaymentMethod = keyof typeof PAYMENT_METHODS

/** What "Simulate failure" can do: decline outright, or fail after money left the account (auto-refunded). */
export const SIMULATIONS = { none: 'Payment succeeds', declined: 'Bank declines the payment', deducted: 'Fails after money is deducted' } as const
export type Simulation = keyof typeof SIMULATIONS

export const holdSchema = z.object({ addressId: z.string().min(1, 'Choose a delivery address') })
export const paySchema = z.object({
  holdId: z.string().min(1),
  method: z.enum(['upi', 'card', 'cod']),
  simulate: z.enum(['none', 'declined', 'deducted']).default('none'),
})
export const cartSetSchema = z.object({ variantId: z.string().min(1), qty: z.number().int().min(0).max(MAX_QTY) })
export const cartMergeSchema = z.object({ items: z.array(z.object({ variantId: z.string().min(1), qty: z.number().int().min(1).max(MAX_QTY) })).max(50) })
