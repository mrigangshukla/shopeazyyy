// Has Cloudinary copy the home page hero photo from Pexels (free to use under the Pexels licence).
// Run once: npx tsx --env-file=.env.local scripts/upload-hero.ts   (needs CLOUDINARY_* in .env.local)
import { createHash } from 'node:crypto'

const env = (name: string) => {
  const v = process.env[name]
  if (!v) throw new Error(`${name} is not set in .env.local`)
  return v
}
const params: Record<string, string> = { overwrite: 'false', public_id: 'shopeazyyy/site/hero-shopping', timestamp: String(Math.floor(Date.now() / 1000)) }
const toSign = Object.keys(params).sort().map((k) => `${k}=${params[k]}`).join('&')
const signature = createHash('sha1').update(toSign + env('CLOUDINARY_API_SECRET')).digest('hex')
const file = 'https://images.pexels.com/photos/8770965/pexels-photo-8770965.jpeg?auto=compress&cs=tinysrgb&w=2400'
const res = await fetch(`https://api.cloudinary.com/v1_1/${env('CLOUDINARY_CLOUD_NAME')}/image/upload`, {
  method: 'POST',
  body: new URLSearchParams({ ...params, file, api_key: env('CLOUDINARY_API_KEY'), signature }),
})
const body = (await res.json()) as { secure_url?: string; width?: number; height?: number; error?: { message: string } }
if (!res.ok) throw new Error(`Cloudinary upload failed: HTTP ${res.status} ${body.error?.message ?? ''}`)
console.log(body.secure_url, `${body.width}×${body.height}`)
