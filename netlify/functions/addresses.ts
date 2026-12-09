// /api/addresses/*: the signed-in shopper's saved delivery addresses.
import type { Config } from '@netlify/functions'
import { randomBytes } from 'node:crypto'
import { addressSchema, type Address } from '../../shared/shop.ts'
import { db } from '../lib/db.ts'
import { body, handle, HttpError, json } from '../lib/http.ts'
import { requireUser } from '../lib/session.ts'

export const config: Config = { path: ['/api/addresses', '/api/addresses/*'] }

const MAX_ADDRESSES = 10

interface Row { id: string; full_name: string; phone: string; line1: string; line2: string | null; city: string; state: string; pincode: string; is_default: boolean }
const toAddress = (r: Row): Address => ({ id: r.id, fullName: r.full_name, phone: r.phone, line1: r.line1, line2: r.line2, city: r.city, state: r.state, pincode: r.pincode, isDefault: r.is_default })

export default async (req: Request): Promise<Response> =>
  handle(async () => {
    const user = await requireUser(req)
    const sql = db()
    const [id, sub] = new URL(req.url).pathname.replace(/^\/api\/addresses\/?/, '').split('/')
    const list = async (status = 200) => {
      const rows = (await sql`SELECT * FROM addresses WHERE user_id = ${user.id} ORDER BY is_default DESC, id`) as Row[]
      return json({ addresses: rows.map(toAddress) }, status)
    }

    if (req.method === 'GET' && !id) return list()

    if (req.method === 'POST' && !id) {
      const a = await body(req, addressSchema)
      const [{ n }] = (await sql`SELECT count(*)::int AS n FROM addresses WHERE user_id = ${user.id}`) as { n: number }[]
      if (n >= MAX_ADDRESSES) throw new HttpError(400, `You can save up to ${MAX_ADDRESSES} addresses. Delete one first.`)
      const makeDefault = a.isDefault || n === 0
      const newId = `A${randomBytes(5).toString('hex').toUpperCase()}`
      await sql.transaction([
        ...(makeDefault ? [sql`UPDATE addresses SET is_default = false WHERE user_id = ${user.id}`] : []),
        sql`INSERT INTO addresses (id, user_id, full_name, phone, line1, line2, city, state, pincode, is_default)
            VALUES (${newId}, ${user.id}, ${a.fullName}, ${a.phone}, ${a.line1}, ${a.line2}, ${a.city}, ${a.state}, ${a.pincode}, ${makeDefault})`,
      ])
      return list(201)
    }

    if (req.method === 'POST' && id && sub === 'default') {
      const [, set] = await sql.transaction([
        sql`UPDATE addresses SET is_default = false WHERE user_id = ${user.id} AND id <> ${id}`,
        sql`UPDATE addresses SET is_default = true WHERE user_id = ${user.id} AND id = ${id} RETURNING id`,
      ])
      if (!(set as unknown[]).length) throw new HttpError(404, 'Address not found')
      return list()
    }

    if (req.method === 'DELETE' && id) {
      const gone = (await sql`DELETE FROM addresses WHERE user_id = ${user.id} AND id = ${id} RETURNING is_default`) as { is_default: boolean }[]
      if (!gone.length) throw new HttpError(404, 'Address not found')
      // keep one default if any address is left
      if (gone[0].is_default) await sql`UPDATE addresses SET is_default = true WHERE id = (SELECT id FROM addresses WHERE user_id = ${user.id} ORDER BY id LIMIT 1)`
      return list()
    }

    throw new HttpError(405, 'Method not allowed')
  })
