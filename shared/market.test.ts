import { describe, expect, it } from 'vitest'
import { checkImageFile, earnings, listingSchema, MAX_IMAGE_BYTES, slugify, type SellerOrderLine } from './market.ts'

const base = {
  name: 'Hand-block Printed Kurta', categoryId: 'mens', type: 'Kurta', brand: 'Chai Corner',
  description: 'Soft cotton kurta, block printed by hand in Sanganer.', mrp: 1999, price: 1499,
  images: ['https://res.cloudinary.com/demo/image/upload/a.jpg'],
  variants: [{ color: 'Indigo', size: 'M', stock: 5 }],
}
const issues = (input: unknown) => {
  const r = listingSchema.safeParse(input)
  return r.success ? [] : r.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`)
}

describe('listingSchema', () => {
  it('accepts a simple listing and fills defaults', () => {
    const r = listingSchema.parse(base)
    expect(r.variants[0]).toMatchObject({ color: 'Indigo', size: 'M', option: null, priceDelta: 0, stock: 5 })
    expect(r.tags).toEqual([])
  })
  it('rejects a price above the MRP', () => {
    expect(issues({ ...base, price: 2500 })).toContain('price: The price cannot be more than the MRP')
  })
  it('rejects a variant that brings the price to zero', () => {
    expect(issues({ ...base, variants: [{ size: 'M', priceDelta: -1499, stock: 1 }] })[0]).toMatch(/^variants.0.priceDelta/)
  })
  it('rejects duplicate variants, ignoring case', () => {
    expect(issues({ ...base, variants: [{ color: 'Red', size: 'M', stock: 1 }, { color: 'red', size: 'm', stock: 2 }] })).toContain('variants.1.color: Two variants are the same')
  })
  it('needs each variant described when there are several', () => {
    expect(issues({ ...base, variants: [{ stock: 1 }, { color: 'Red', stock: 2 }] })).toContain('variants: With more than one variant, give each a colour, size or option')
  })
  it('needs a name for the option column', () => {
    expect(issues({ ...base, variants: [{ option: '128 GB', stock: 1 }] })).toContain('optionLabel: Name the option, for example Storage or Capacity')
  })
  it('treats empty number boxes as missing, not 0', () => {
    const out = issues({ ...base, mrp: '', price: '', variants: [{ size: 'M', stock: '' }] })
    expect(out).toContain('mrp: Enter the MRP')
    expect(out).toContain('price: Enter the price')
    expect(out).toContain('variants.0.stock: Enter the stock')
    expect(out.some((i) => i.includes('priceDelta'))).toBe(false)
  })
  it('needs a photo and rejects negative stock', () => {
    expect(issues({ ...base, images: [] })).toContain('images: Add at least one photo')
    expect(issues({ ...base, variants: [{ stock: -1 }] })).toContain('variants.0.stock: Stock cannot be negative')
  })
})

describe('earnings', () => {
  const line = (orderId: string, qty: number, unitPrice: number, payout: SellerOrderLine['payout']) => ({ orderId, qty, unitPrice, payout })
  it('takes 10% commission and splits paid from pending', () => {
    const e = earnings([line('A', 2, 1000, 'paid'), line('A', 1, 500, 'pending'), line('B', 1, 999, 'pending')])
    expect(e).toEqual({ gross: 3499, commission: 350, net: 3149, paid: 1800, pending: 1349, orders: 2, units: 4 })
  })
  it('ignores cancelled and returned items', () => {
    expect(earnings([line('A', 1, 1000, 'none')])).toEqual({ gross: 0, commission: 0, net: 0, paid: 0, pending: 0, orders: 0, units: 0 })
  })
})

describe('checkImageFile', () => {
  it('allows JPG, PNG and WebP up to 5 MB', () => {
    expect(checkImageFile({ type: 'image/webp', size: MAX_IMAGE_BYTES })).toBeNull()
    expect(checkImageFile({ type: 'image/jpeg', size: MAX_IMAGE_BYTES + 1 })).toMatch(/over 5 MB/)
    expect(checkImageFile({ type: 'image/gif', size: 10 })).toMatch(/JPG, PNG or WebP/)
    expect(checkImageFile({ type: 'image/svg+xml', size: 10 })).toMatch(/JPG, PNG or WebP/)
  })
})

describe('slugify', () => {
  it('makes readable URL slugs', () => {
    expect(slugify('  Chai & Chapters: Kolkata! ')).toBe('chai-chapters-kolkata')
    expect(slugify('Café Déjà Vu')).toBe('cafe-deja-vu')
    expect(slugify('!!!')).toBe('')
  })
})
