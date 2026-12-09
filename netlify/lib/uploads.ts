// Uploaded photos: who owns them, what they're attached to, and taking them down.
import type { UploadKind } from '../../shared/market.ts'
import { destroy } from './cloudinary.ts'
import { db } from './db.ts'
import { HttpError } from './http.ts'

/** Shown in place of a listing's main photo after it was taken down. */
export const PLACEHOLDER_IMAGE = '/placeholder-product.svg'

export interface UploadRow { id: string; user_id: string | null; kind: UploadKind; ref_id: string | null; public_id: string; url: string; bytes: number | null; reports: number; hidden: boolean }

/** Folder for people's photos; the dev database uses its own so test uploads are easy to clear. */
export const uploadFolder = () => process.env.UPLOAD_FOLDER || 'shopeazyyy/uploads'

/**
 * Checks that every URL is a finished upload of this kind by this person, not taken down,
 * and not attached to anything else, then attaches them to `refId`.
 */
export async function claimUploads(userId: string, kind: UploadKind, urls: string[], refId: string): Promise<void> {
  await checkUploads(userId, kind, urls, refId)
  await attachUploads(userId, urls, refId)
}

/** The checks of claimUploads alone, for use before the item they'll belong to exists. */
export async function checkUploads(userId: string, kind: UploadKind, urls: string[], refId: string): Promise<void> {
  if (!urls.length) return
  const rows = (await db()`SELECT * FROM uploads WHERE url = ANY(${urls}) AND user_id = ${userId} AND kind = ${kind} AND bytes IS NOT NULL`) as UploadRow[]
  const byUrl = new Map(rows.map((r) => [r.url, r]))
  for (const url of urls) {
    const r = byUrl.get(url)
    if (!r) throw new HttpError(400, 'One of the photos was not uploaded from your account. Please upload it again.')
    if (r.hidden) throw new HttpError(400, 'One of the photos was taken down after reports. Please choose another.')
    if (r.ref_id && r.ref_id !== refId) throw new HttpError(400, 'One of the photos is already used somewhere else. Please upload it again.')
  }
}

export async function attachUploads(userId: string, urls: string[], refId: string): Promise<void> {
  if (urls.length) await db()`UPDATE uploads SET ref_id = ${refId} WHERE url = ANY(${urls}) AND user_id = ${userId}`
}

/** Deletes this item's photos that are no longer used (from Cloudinary too). */
export async function dropUnused(kind: UploadKind, refId: string, keep: string[]): Promise<void> {
  const gone = (await db()`DELETE FROM uploads WHERE kind = ${kind} AND ref_id = ${refId} AND NOT (url = ANY(${keep})) RETURNING public_id`) as { public_id: string }[]
  await Promise.all(gone.map((g) => destroy(g.public_id)))
}

/** Takes a photo down everywhere it appears. The file is kept until admin decides. */
export async function hideUpload(u: UploadRow): Promise<void> {
  const sql = db()
  await sql.transaction([
    sql`UPDATE uploads SET hidden = true WHERE id = ${u.id}`,
    sql`UPDATE products SET images = array_remove(images, ${u.url}) WHERE ${u.url} = ANY(images)`,
    // a main photo is replaced by the next gallery photo, or a placeholder with the listing paused
    sql`UPDATE products SET image = coalesce(images[1], ${PLACEHOLDER_IMAGE}), images = coalesce(images[2:], '{}'), paused = paused OR images[1] IS NULL WHERE image = ${u.url}`,
    sql`UPDATE reviews SET images = array_remove(images, ${u.url}) WHERE ${u.url} = ANY(images)`,
    sql`UPDATE users SET avatar = NULL WHERE avatar = ${u.url}`,
    sql`UPDATE sellers SET logo = NULL WHERE logo = ${u.url}`,
  ])
}
