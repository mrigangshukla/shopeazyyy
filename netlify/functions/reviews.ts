// /api/reviews/*: reviews by people whose order of the product has been delivered.
//   GET  /api/reviews/eligibility?product=ID  -> {canReview, reason}
//   POST /api/reviews                         -> {review}
import type { Config } from '@netlify/functions'
import { randomBytes } from 'node:crypto'
import { reviewSchema } from '../../shared/market.ts'
import type { Review } from '../../shared/shop.ts'
import { db } from '../lib/db.ts'
import { body, handle, HttpError, json } from '../lib/http.ts'
import { requireUser } from '../lib/session.ts'
import { attachUploads, checkUploads } from '../lib/uploads.ts'

export const config: Config = { path: ['/api/reviews', '/api/reviews/*'] }

type Eligibility = { canReview: true; reason: null } | { canReview: false; reason: 'not_bought' | 'not_delivered' | 'already_reviewed' }

async function eligibility(userId: string, productId: string): Promise<Eligibility> {
  const [r] = (await db()`
    SELECT EXISTS (SELECT 1 FROM reviews WHERE product_id = ${productId} AND user_id = ${userId}) AS reviewed,
           EXISTS (SELECT 1 FROM order_items oi JOIN orders o ON o.id = oi.order_id
                   WHERE o.user_id = ${userId} AND oi.product_id = ${productId} AND oi.status <> 'cancelled' AND o.cancelled_at IS NULL) AS bought,
           EXISTS (SELECT 1 FROM order_items oi JOIN orders o ON o.id = oi.order_id
                   WHERE o.user_id = ${userId} AND oi.product_id = ${productId} AND oi.status <> 'cancelled' AND o.cancelled_at IS NULL
                     AND o.delivered_at <= now()) AS delivered`) as { reviewed: boolean; bought: boolean; delivered: boolean }[]
  if (r.reviewed) return { canReview: false, reason: 'already_reviewed' }
  if (!r.bought) return { canReview: false, reason: 'not_bought' }
  if (!r.delivered) return { canReview: false, reason: 'not_delivered' }
  return { canReview: true, reason: null }
}

export default async (req: Request): Promise<Response> =>
  handle(async () => {
    const user = await requireUser(req)
    const url = new URL(req.url)
    const action = url.pathname.replace(/^\/api\/reviews\/?/, '')

    if (req.method === 'GET' && action === 'eligibility') {
      const product = url.searchParams.get('product') ?? ''
      return json(await eligibility(user.id, product.slice(0, 20)))
    }

    if (req.method === 'POST' && !action) {
      const r = await body(req, reviewSchema)
      const ok = await eligibility(user.id, r.productId)
      if (!ok.canReview) {
        const why = { already_reviewed: 'You have already reviewed this product.', not_bought: 'You can review products you have bought.', not_delivered: 'You can review this once it has been delivered.' }
        throw new HttpError(403, why[ok.reason])
      }
      const id = `R${randomBytes(6).toString('hex').toUpperCase()}`
      await checkUploads(user.id, 'review', r.images, id)
      const author = user.name ? `${user.name.split(' ')[0]} ${user.name.split(' ')[1]?.charAt(0) ?? ''}`.trim() : user.username
      const [row] = (await db()`INSERT INTO reviews (id, product_id, user_id, author_name, rating, title, body, fit, verified, created_at, images)
        VALUES (${id}, ${r.productId}, ${user.id}, ${author}, ${r.rating}, ${r.title}, ${r.body}, ${r.fit ?? null}, true, now(), ${r.images})
        RETURNING *`) as Record<string, unknown>[]
      await attachUploads(user.id, r.images, id)
      const review: Review = {
        id, author, rating: row.rating as number, title: row.title as string, body: row.body as string, fit: row.fit as string | null,
        verified: true, createdAt: new Date(row.created_at as string).toISOString(), images: r.images,
      }
      return json({ review }, 201)
    }

    throw new HttpError(404, 'Not found')
  })
