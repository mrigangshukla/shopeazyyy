// Cloudinary from the server: sign browser uploads, look up and delete stored photos.
// The API secret never leaves the server; the browser only gets a one-off signature.
import { createHash } from 'node:crypto'
import { HttpError } from './http.ts'

function config() {
  const cloud = process.env.CLOUDINARY_CLOUD_NAME
  const key = process.env.CLOUDINARY_API_KEY
  const secret = process.env.CLOUDINARY_API_SECRET
  if (!cloud || !key || !secret) throw new HttpError(503, 'Photo uploads are not set up on this site yet.')
  return { cloud, key, secret }
}

export const cloudName = () => config().cloud

/** Cloudinary's signature: SHA-1 of the sorted parameters joined as k=v&k=v, followed by the secret. */
export function signParams(params: Record<string, string>, secret: string): string {
  const toSign = Object.keys(params)
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join('&')
  return createHash('sha1').update(toSign + secret).digest('hex')
}

/** Everything the browser needs to POST one file straight to Cloudinary. */
export function signUpload(publicId: string, formats: readonly string[]) {
  const { cloud, key, secret } = config()
  const params = {
    allowed_formats: formats.join(','),
    public_id: publicId,
    timestamp: String(Math.floor(Date.now() / 1000)),
    // shrink anything huge on the way in, so stored photos stay small
    transformation: 'c_limit,w_2000,h_2000',
  }
  return { url: `https://api.cloudinary.com/v1_1/${cloud}/image/upload`, fields: { ...params, api_key: key, signature: signParams(params, secret) } }
}

export interface Resource { public_id: string; bytes: number; format: string; width: number; height: number; secure_url: string }

const auth = () => {
  const { key, secret } = config()
  return `Basic ${Buffer.from(`${key}:${secret}`).toString('base64')}`
}

/** Looks a photo up in Cloudinary; null if it isn't there. */
export async function getResource(publicId: string): Promise<Resource | null> {
  const { cloud } = config()
  const res = await fetch(`https://api.cloudinary.com/v1_1/${cloud}/resources/image/upload/${publicId.split('/').map(encodeURIComponent).join('/')}`, {
    headers: { authorization: auth() },
  })
  if (res.status === 404) return null
  if (!res.ok) throw new Error(`Cloudinary lookup failed: HTTP ${res.status}`)
  return (await res.json()) as Resource
}

export async function destroy(publicId: string): Promise<void> {
  const { cloud, key, secret } = config()
  const params = { public_id: publicId, invalidate: 'true', timestamp: String(Math.floor(Date.now() / 1000)) }
  const res = await fetch(`https://api.cloudinary.com/v1_1/${cloud}/image/destroy`, {
    method: 'POST',
    body: new URLSearchParams({ ...params, api_key: key, signature: signParams(params, secret) }),
  })
  if (!res.ok) console.error(`Cloudinary delete failed for ${publicId}: HTTP ${res.status}`)
}

/** Stored URL for a public id (no transformation; the browser adds one when showing it). */
export const urlFor = (publicId: string, format: string) => `https://res.cloudinary.com/${config().cloud}/image/upload/${publicId}.${format}`
