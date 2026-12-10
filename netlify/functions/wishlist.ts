// /api/wishlist: the signed-in customer's saved products.
//   GET              -> {items}   (shared/wishlist.ts)
//   PUT    /:product -> save it (id or slug), DELETE /:product -> remove it; both return {items}
import type { Config } from '@netlify/functions'
import { db } from '../lib/db.ts'
import { handle, HttpError, json } from '../lib/http.ts'
import { requireUser } from '../lib/session.ts'
import { addToWishlist, loadWishlist, removeFromWishlist, WishlistError } from '../lib/wishlist.ts'

export const config: Config = { path: ['/api/wishlist', '/api/wishlist/*'] }

export default async (req: Request): Promise<Response> =>
  handle(async () => {
    const user = await requireUser(req)
    const sql = db()
    const key = decodeURIComponent(new URL(req.url).pathname.replace(/^\/api\/wishlist\/?/, ''))
    if (key.length > 120) throw new HttpError(404, 'Not found')
    if (req.method === 'PUT' && key) {
      try {
        await addToWishlist(sql, user.id, key)
      } catch (err) {
        if (err instanceof WishlistError) throw new HttpError(400, err.message)
        throw err
      }
    } else if (req.method === 'DELETE' && key) {
      await removeFromWishlist(sql, user.id, key)
    } else if (req.method !== 'GET' || key) {
      throw new HttpError(404, 'Not found')
    }
    return json({ items: await loadWishlist(sql, user.id) }, 200, { 'cache-control': 'no-store' })
  })
