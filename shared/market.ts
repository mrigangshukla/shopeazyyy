// Marketplace and upload rules shared by the browser and the API.
import { z } from 'zod'

/** The store's departments, in menu order (matches the categories table). */
export const STORE_CATEGORIES = [
  { id: 'womens', name: "Women's" },
  { id: 'mens', name: "Men's" },
  { id: 'footwear', name: 'Footwear' },
  { id: 'electronics', name: 'Electronics' },
  { id: 'home', name: 'Home & Kitchen' },
  { id: 'beauty', name: 'Beauty' },
  { id: 'sports', name: 'Sports' },
  { id: 'books', name: 'Books' },
] as const

// ---- uploads ----
export const UPLOAD_KINDS = ['listing', 'review', 'avatar', 'seller_logo'] as const
export type UploadKind = (typeof UPLOAD_KINDS)[number]

export const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const
export const IMAGE_FORMATS = ['jpg', 'png', 'webp'] as const
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024
export const UPLOADS_PER_HOUR = 30
export const UPLOADS_PER_DAY = 120
/** Reports from this many different people hide a photo until admin reviews it. */
export const REPORTS_TO_HIDE = 3

export const MAX_LISTING_PHOTOS = 6
export const MAX_REVIEW_PHOTOS = 3
export const MAX_LISTINGS = 50
export const MAX_VARIANTS = 30
export const COMMISSION = 0.1

/** Checks a picked file before it is uploaded. Returns an error message, or null if it's fine. */
export function checkImageFile(file: { type: string; size: number }): string | null {
  if (!(IMAGE_TYPES as readonly string[]).includes(file.type)) return 'Please choose a JPG, PNG or WebP photo.'
  if (file.size > MAX_IMAGE_BYTES) return 'That photo is over 5 MB. Please choose a smaller one.'
  if (file.size === 0) return 'That file is empty.'
  return null
}

export const signSchema = z.object({ kind: z.enum(UPLOAD_KINDS) })
export const confirmSchema = z.object({ publicId: z.string().min(1).max(200) })
export const reportSchema = z.object({
  url: z.string().url().max(500),
  reason: z.enum(['inappropriate', 'not_the_product', 'spam', 'copyright', 'other']),
})
export const REPORT_REASONS: Record<z.infer<typeof reportSchema>['reason'], string> = {
  inappropriate: 'Offensive or inappropriate',
  not_the_product: "Doesn't show the product",
  spam: 'Spam or advertising',
  copyright: "Someone else's photo",
  other: 'Something else',
}

/** Only photos stored in our own Cloudinary folder can be attached to anything. */
export const isOurUpload = (url: string, cloud: string) => url.startsWith(`https://res.cloudinary.com/${cloud}/image/upload/`)

// ---- shops ----
const text = (min: number, max: number, what: string) =>
  z
    .string()
    .trim()
    .min(1, `Enter ${what}`)
    .min(min, `${what[0].toUpperCase() + what.slice(1)} needs at least ${min} characters`)
    .max(max, `Keep it under ${max} characters`)

export const shopSchema = z.object({
  name: text(3, 40, 'a shop name'),
  city: text(2, 40, 'a city'),
  description: text(10, 300, 'a short description'),
  logo: z.string().url().max(500).nullable().optional(),
})
export type ShopInput = z.infer<typeof shopSchema>

export function slugify(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .replace(/[\s_-]+/g, '-')
    .slice(0, 50)
    .replace(/-$/, '')
}

// ---- listings ----
const optional = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Keep it under ${max} characters`)
    .nullable()
    .optional()
    .transform((v) => (v ? v : null))

/** Number from a form field; an empty box counts as missing rather than 0. */
const num = <T extends z.ZodType>(inner: T) => z.preprocess((v) => (typeof v === 'string' && v.trim() === '' ? undefined : v), inner)

export const variantSchema = z.object({
  id: z.string().max(40).optional(), // existing variant being edited
  color: optional(30),
  size: optional(20),
  option: optional(30),
  priceDelta: z.coerce.number().int().min(-100000).max(100000).default(0),
  stock: num(z.coerce.number({ message: 'Enter the stock' }).int('Whole numbers only').min(0, 'Stock cannot be negative').max(9999, 'Up to 9,999')),
})

export const listingSchema = z
  .object({
    name: text(5, 80, 'a product name'),
    categoryId: z.string().min(1, 'Choose a category').max(20),
    type: text(2, 40, 'the kind of product'),
    brand: text(2, 40, 'a brand'),
    description: text(20, 2000, 'a description'),
    mrp: num(z.coerce.number({ message: 'Enter the MRP' }).int('Whole rupees only').min(1, 'Enter the MRP').max(500000, 'Up to ₹5,00,000')),
    price: num(z.coerce.number({ message: 'Enter the price' }).int('Whole rupees only').min(1, 'Enter the price').max(500000, 'Up to ₹5,00,000')),
    optionLabel: optional(20),
    tags: z.array(z.string().trim().toLowerCase().min(1).max(20)).max(10).default([]),
    images: z.array(z.string().url().max(500)).min(1, 'Add at least one photo').max(MAX_LISTING_PHOTOS, `Up to ${MAX_LISTING_PHOTOS} photos`),
    variants: z.array(variantSchema).min(1, 'Add at least one variant').max(MAX_VARIANTS, `Up to ${MAX_VARIANTS} variants`),
  })
  .superRefine((l, ctx) => {
    if (l.price > l.mrp) ctx.addIssue({ code: 'custom', path: ['price'], message: 'The price cannot be more than the MRP' })
    const seen = new Set<string>()
    l.variants.forEach((v, i) => {
      if (l.price >= 1 && l.price + v.priceDelta < 1) ctx.addIssue({ code: 'custom', path: ['variants', i, 'priceDelta'], message: 'This makes the price ₹0 or less' })
      const key = [v.color, v.size, v.option].map((x) => (x ?? '').toLowerCase()).join('|')
      if (seen.has(key)) ctx.addIssue({ code: 'custom', path: ['variants', i, 'color'], message: 'Two variants are the same' })
      seen.add(key)
    })
    if (l.variants.length > 1 && l.variants.some((v) => !v.color && !v.size && !v.option))
      ctx.addIssue({ code: 'custom', path: ['variants'], message: 'With more than one variant, give each a colour, size or option' })
    if (l.variants.some((v) => v.option) && !l.optionLabel)
      ctx.addIssue({ code: 'custom', path: ['optionLabel'], message: 'Name the option, for example Storage or Capacity' })
  })
export type ListingInput = z.input<typeof listingSchema>

export const pauseSchema = z.object({ paused: z.boolean() })

// ---- reviews ----
export const FITS = { runs_small: 'Runs small', true_to_size: 'True to size', runs_large: 'Runs large' } as const
export const reviewSchema = z.object({
  productId: z.string().min(1).max(20),
  rating: z.number().int().min(1, 'Choose a star rating').max(5),
  title: text(3, 80, 'a title'),
  body: text(10, 1500, 'your review'),
  fit: z.enum(['runs_small', 'true_to_size', 'runs_large']).nullable().optional(),
  images: z.array(z.string().url().max(500)).max(MAX_REVIEW_PHOTOS, `Up to ${MAX_REVIEW_PHOTOS} photos`).default([]),
})

// ---- seller dashboard ----
export interface SellerShop { id: string; slug: string; name: string; city: string; description: string; logo: string | null; rating: number | null; isSeed: boolean; createdAt: string }
export interface SellerListing {
  id: string; slug: string; name: string; image: string; price: number; mrp: number; stock: number; variantCount: number
  sold: number; paused: boolean; hidden: boolean; categoryId: string; updatedAt: string
}
export interface SellerOrderLine {
  orderId: string; placedAt: string; status: string; itemStatus: string; name: string; variantLabel: string; qty: number; unitPrice: number
  buyerCity: string; payout: 'pending' | 'paid' | 'none'
}
export interface Earnings { gross: number; commission: number; net: number; paid: number; pending: number; orders: number; units: number }

/** Sales minus the store's commission. Cancelled and returned items earn nothing. */
export function earnings(lines: Pick<SellerOrderLine, 'qty' | 'unitPrice' | 'payout' | 'orderId'>[]): Earnings {
  let gross = 0, paid = 0, pending = 0, units = 0
  const orders = new Set<string>()
  for (const l of lines) {
    if (l.payout === 'none') continue
    const amount = l.qty * l.unitPrice
    const net = Math.round(amount * (1 - COMMISSION))
    gross += amount
    units += l.qty
    orders.add(l.orderId)
    if (l.payout === 'paid') paid += net
    else pending += net
  }
  // per-line rounding, so the parts always add up
  return { gross, commission: gross - paid - pending, net: paid + pending, paid, pending, orders: orders.size, units }
}
