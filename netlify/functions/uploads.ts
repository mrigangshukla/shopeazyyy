// /api/uploads/*: signed photo uploads straight from the browser to Cloudinary, avatars, and reports.
//   POST sign     {kind}          -> {url, fields}: the browser POSTs the file to Cloudinary with these
//   POST confirm  {publicId}      -> {id, url} once the server has checked the stored file
//   POST avatar   {url | null}    -> sets or removes the profile picture
//   POST report   {url, reason}   -> one report per person; enough reports hide the photo
import type { Config } from '@netlify/functions'
import { randomBytes } from 'node:crypto'
import { z } from 'zod'
import { confirmSchema, IMAGE_FORMATS, MAX_IMAGE_BYTES, REPORTS_TO_HIDE, reportSchema, signSchema, UPLOADS_PER_DAY, UPLOADS_PER_HOUR } from '../../shared/market.ts'
import { destroy, getResource, signUpload, urlFor } from '../lib/cloudinary.ts'
import { db } from '../lib/db.ts'
import { body, handle, HttpError, json } from '../lib/http.ts'
import { publicUser, requireUser } from '../lib/session.ts'
import { claimUploads, hideUpload, uploadFolder, type UploadRow } from '../lib/uploads.ts'

export const config: Config = { path: '/api/uploads/*' }

const newId = () => `UP${randomBytes(6).toString('hex').toUpperCase()}`

export default async (req: Request): Promise<Response> =>
  handle(async () => {
    if (req.method !== 'POST') throw new HttpError(405, 'Method not allowed')
    const user = await requireUser(req)
    const sql = db()
    const action = new URL(req.url).pathname.replace(/^\/api\/uploads\/?/, '')

    if (action === 'sign') {
      const { kind } = await body(req, signSchema)
      // every signature counts, finished or not, so the limit can't be dodged by never confirming
      const [{ hour, day }] = (await sql`
        SELECT count(*) FILTER (WHERE created_at > now() - interval '1 hour')::int AS hour, count(*)::int AS day
        FROM uploads WHERE user_id = ${user.id} AND created_at > now() - interval '1 day'`) as { hour: number; day: number }[]
      if (hour >= UPLOADS_PER_HOUR || day >= UPLOADS_PER_DAY) throw new HttpError(429, 'You have uploaded a lot of photos recently. Please try again later.')
      const publicId = `${uploadFolder()}/${kind}/${user.id}-${randomBytes(8).toString('hex')}`
      const signed = signUpload(publicId, IMAGE_FORMATS)
      await sql`INSERT INTO uploads (id, user_id, kind, public_id, url) VALUES (${newId()}, ${user.id}, ${kind}, ${publicId}, '')`
      return json({ ...signed, publicId })
    }

    if (action === 'confirm') {
      const { publicId } = await body(req, confirmSchema)
      const [row] = (await sql`SELECT * FROM uploads WHERE public_id = ${publicId} AND user_id = ${user.id}`) as UploadRow[]
      if (!row) throw new HttpError(404, 'Upload not found. Please try again.')
      if (row.bytes !== null) return json({ id: row.id, url: row.url })
      const r = await getResource(publicId)
      if (!r) throw new HttpError(400, "The photo didn't reach our storage. Please try again.")
      if (r.bytes > MAX_IMAGE_BYTES || !(IMAGE_FORMATS as readonly string[]).includes(r.format)) {
        await destroy(publicId)
        await sql`DELETE FROM uploads WHERE id = ${row.id}`
        throw new HttpError(400, 'Please choose a JPG, PNG or WebP photo under 5 MB.')
      }
      const url = urlFor(publicId, r.format)
      await sql`UPDATE uploads SET url = ${url}, bytes = ${r.bytes} WHERE id = ${row.id}`
      return json({ id: row.id, url }, 201)
    }

    if (action === 'avatar') {
      const { url } = await body(req, z.object({ url: z.string().url().max(500).nullable() }))
      if (url) await claimUploads(user.id, 'avatar', [url], user.id)
      const old = user.avatar
      const [u] = await sql`UPDATE users SET avatar = ${url} WHERE id = ${user.id} RETURNING *`
      if (old && old !== url) {
        const gone = (await sql`DELETE FROM uploads WHERE url = ${old} AND user_id = ${user.id} RETURNING public_id`) as { public_id: string }[]
        await Promise.all(gone.map((g) => destroy(g.public_id)))
      }
      return json({ user: publicUser(u as Parameters<typeof publicUser>[0]) })
    }

    if (action === 'report') {
      const { url, reason } = await body(req, reportSchema)
      const [u] = (await sql`SELECT * FROM uploads WHERE url = ${url} AND bytes IS NOT NULL`) as UploadRow[]
      // Our own catalogue photos aren't uploads; thank the reporter either way.
      if (!u || u.hidden || u.user_id === user.id) return json({ ok: true })
      const [, [counted]] = (await sql.transaction([
        sql`INSERT INTO upload_reports (upload_id, user_id, reason) VALUES (${u.id}, ${user.id}, ${reason}) ON CONFLICT DO NOTHING`,
        sql`UPDATE uploads SET reports = (SELECT count(*) FROM upload_reports WHERE upload_id = ${u.id}) WHERE id = ${u.id} RETURNING reports`,
      ])) as [unknown, { reports: number }[]]
      if (counted.reports >= REPORTS_TO_HIDE) await hideUpload(u)
      return json({ ok: true, hidden: counted.reports >= REPORTS_TO_HIDE })
    }

    throw new HttpError(404, 'Not found')
  })
