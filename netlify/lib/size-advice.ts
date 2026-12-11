// Loads what shared/size.ts needs for one signed-in customer and product: the product's sizes and
// fit notes, sizes they bought before in the same category, and sizes Sylvie knows about them.
import type { NeonQueryFunction } from '@neondatabase/serverless'
import { adviseSize, type Fit, type SizeAdvice } from '../../shared/size.ts'

export async function sizeAdviceFor(sql: NeonQueryFunction<false, false>, userId: string, product: string): Promise<SizeAdvice | null> {
  const [sizes, fits, bought, persona] = (await sql.transaction([
    sql`SELECT DISTINCT v.size FROM variants v JOIN products p ON p.id = v.product_id WHERE (p.id = ${product} OR p.slug = ${product}) AND v.size IS NOT NULL AND NOT v.retired`,
    sql`SELECT r.fit, count(*)::int AS n FROM reviews r JOIN products p ON p.id = r.product_id WHERE (p.id = ${product} OR p.slug = ${product}) AND r.fit IS NOT NULL GROUP BY r.fit`,
    sql`SELECT v.size FROM order_items oi JOIN orders o ON o.id = oi.order_id JOIN variants v ON v.id = oi.variant_id JOIN products bp ON bp.id = v.product_id
        WHERE o.user_id = ${userId} AND v.size IS NOT NULL AND oi.status NOT IN ('cancelled', 'returned')
          AND bp.category_id = (SELECT category_id FROM products WHERE id = ${product} OR slug = ${product} LIMIT 1)`,
    sql`SELECT data->'shopping'->'sizes' AS sizes FROM personas WHERE user_id = ${userId}`,
  ])) as [{ size: string }[], { fit: keyof Fit; n: number }[], { size: string }[], { sizes: Record<string, string> | null }[]]
  if (!sizes.length) return null
  const fit: Fit = { runs_small: 0, true_to_size: 0, runs_large: 0 }
  for (const f of fits) if (f.fit in fit) fit[f.fit] = f.n
  return adviseSize(sizes.map((s) => s.size), fit, bought.map((b) => b.size), Object.values(persona[0]?.sizes ?? {}))
}
