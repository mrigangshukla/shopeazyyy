import type { CartLine } from '../../shared/shop.ts'
import { variantLabel } from '../../shared/shop.ts'

/** Columns that describe a cart line, given `v` = variants, `p` = products, `s` = sellers. */
export const LINE_COLUMNS = `v.id AS variant_id, p.id AS product_id, p.slug, p.name, p.image, v.color, v.size, v.option,
  p.price + v.price_delta AS unit_price, p.mrp + v.price_delta AS mrp, v.stock, s.name AS seller_name`

export interface LineRow {
  variant_id: string; product_id: string; slug: string; name: string; image: string; color: string | null; size: string | null; option: string | null
  unit_price: number; mrp: number; stock: number; seller_name: string; qty: number
}

export const toLine = (r: LineRow): CartLine => ({
  variantId: r.variant_id, productId: r.product_id, slug: r.slug, name: r.name, image: r.image, variantLabel: variantLabel(r),
  unitPrice: Number(r.unit_price), mrp: Number(r.mrp), qty: r.qty, stock: r.stock, sellerName: r.seller_name,
})
