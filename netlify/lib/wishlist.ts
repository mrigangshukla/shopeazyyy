// The signed-in customer's wishlist, for /api/wishlist and Sylvie's wishlist tools.
import type { NeonQueryFunction } from '@neondatabase/serverless'
import { MAX_WISHLIST, type WishItem } from '../../shared/wishlist.ts'
import { CARD_COLUMNS, CARD_CTES, CARD_JOINS, toCard, type CardRow } from './catalog-sql.ts'

type Sql = NeonQueryFunction<false, false>
export class WishlistError extends Error {}

/** Newest first. Products taken off sale are left out (they stay saved, in case they return). */
export async function loadWishlist(sql: Sql, userId: string): Promise<WishItem[]> {
  const rows = (await sql.query(
    `WITH ${CARD_CTES}
     SELECT ${CARD_COLUMNS}, w.price_at_add, w.created_at AS added_at
     ${CARD_JOINS} JOIN wishlist w ON w.product_id = p.id
     WHERE w.user_id = $1 AND p.listed ORDER BY w.created_at DESC`,
    [userId],
  )) as (CardRow & { price_at_add: number; added_at: string })[]
  return rows.map((r) => ({ ...toCard(r), priceAtAdd: r.price_at_add, addedAt: new Date(r.added_at).toISOString() }))
}

/** `key`: product id or slug. Saving one that's already saved keeps its original price. */
export async function addToWishlist(sql: Sql, userId: string, key: string): Promise<{ id: string; name: string; price: number }> {
  const [count] = (await sql`SELECT count(*)::int AS n FROM wishlist WHERE user_id = ${userId}`) as { n: number }[]
  const rows = (await sql`INSERT INTO wishlist (user_id, product_id, price_at_add)
    SELECT ${userId}, p.id, p.price FROM products p WHERE (p.id = ${key} OR p.slug = ${key}) AND p.listed
      AND (${count.n} < ${MAX_WISHLIST} OR EXISTS (SELECT 1 FROM wishlist WHERE user_id = ${userId} AND product_id = p.id))
    ON CONFLICT (user_id, product_id) DO UPDATE SET product_id = EXCLUDED.product_id
    RETURNING product_id`) as { product_id: string }[]
  if (!rows.length) {
    if (count.n >= MAX_WISHLIST) throw new WishlistError(`Your wishlist is full (${MAX_WISHLIST} items). Remove something first.`)
    throw new WishlistError('No such product.')
  }
  const [p] = (await sql`SELECT id, name, price FROM products WHERE id = ${rows[0].product_id}`) as { id: string; name: string; price: number }[]
  return p
}

export async function removeFromWishlist(sql: Sql, userId: string, key: string): Promise<void> {
  await sql`DELETE FROM wishlist WHERE user_id = ${userId} AND product_id IN (SELECT id FROM products WHERE id = ${key} OR slug = ${key})`
}
