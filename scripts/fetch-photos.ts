// Finds a photo for every seed product on Pixabay and has Cloudinary copy it (Cloudinary's servers
// fetch the image, so nothing is downloaded to this machine). Records each photographer's credit in
// shared/seed/photo-credits.json and skips products already listed there, so it is safe to re-run.
// Run: npm run photos   (needs PIXABAY_API_KEY and CLOUDINARY_* in .env.local)
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { generate, productPhotoId } from '../shared/seed/generate.ts'

const env = (name: string) => {
  const v = process.env[name]
  if (!v) throw new Error(`${name} is not set in .env.local`)
  return v
}
const PIXABAY_KEY = env('PIXABAY_API_KEY')
const CLOUD = env('CLOUDINARY_CLOUD_NAME')
const API_KEY = env('CLOUDINARY_API_KEY')
const API_SECRET = env('CLOUDINARY_API_SECRET')

const CREDITS_FILE = 'shared/seed/photo-credits.json'
type Credit = { pixabay_id: number; page: string; author: string }
const credits: Record<string, Credit> = existsSync(CREDITS_FILE) ? JSON.parse(readFileSync(CREDITS_FILE, 'utf8')) : {}
const save = () => writeFileSync(CREDITS_FILE, JSON.stringify(Object.fromEntries(Object.entries(credits).sort()), null, 2) + '\n')

interface Hit { id: number; largeImageURL: string; pageURL: string; user: string }
const cache = new Map<string, Hit[]>()
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

async function search(query: string): Promise<Hit[]> {
  const cached = cache.get(query)
  if (cached) return cached
  const url = `https://pixabay.com/api/?${new URLSearchParams({ key: PIXABAY_KEY, q: query, image_type: 'photo', safesearch: 'true', per_page: '30' })}`
  for (let attempt = 0; attempt < 4; attempt++) {
    const res = await fetch(url)
    if (res.status === 429) { await sleep(30_000); continue }
    if (!res.ok) throw new Error(`Pixabay search failed for "${query}": HTTP ${res.status}`)
    const hits = ((await res.json()) as { hits: Hit[] }).hits
    cache.set(query, hits)
    await sleep(800) // Pixabay allows 100 searches a minute
    return hits
  }
  throw new Error(`Pixabay kept rate-limiting "${query}"`)
}

/** Signed upload where Cloudinary fetches the image from `remoteUrl` itself. */
async function uploadFromUrl(remoteUrl: string, publicId: string): Promise<void> {
  const params: Record<string, string> = { overwrite: 'true', public_id: publicId, timestamp: String(Math.floor(Date.now() / 1000)) }
  const toSign = Object.keys(params).sort().map((k) => `${k}=${params[k]}`).join('&')
  const signature = createHash('sha1').update(toSign + API_SECRET).digest('hex')
  const body = new URLSearchParams({ ...params, file: remoteUrl, api_key: API_KEY, signature })
  const res = await fetch(`https://api.cloudinary.com/v1_1/${CLOUD}/image/upload`, { method: 'POST', body })
  if (!res.ok) throw new Error(`Cloudinary upload failed for ${publicId}: HTTP ${res.status} ${(await res.text()).slice(0, 200)}`)
}

const { products } = generate(new Date())
const usedByQuery = new Map<string, number>()
let uploaded = 0
const failed: string[] = []

for (const p of products) {
  const n = usedByQuery.get(p.photo_query) ?? 0
  usedByQuery.set(p.photo_query, n + 1)
  if (credits[p.id]) continue
  const hits = await search(p.photo_query)
  const hit = hits[n % Math.max(1, hits.length)] // a different photo for each product of the same type
  if (!hit) { failed.push(`${p.id} (no results for "${p.photo_query}")`); continue }
  try {
    await uploadFromUrl(hit.largeImageURL, productPhotoId(p.id))
    credits[p.id] = { pixabay_id: hit.id, page: hit.pageURL, author: hit.user }
    uploaded++
    if (uploaded % 20 === 0) { save(); console.log(`  ${uploaded} uploaded...`) }
  } catch (err) {
    failed.push(`${p.id} (${(err as Error).message})`)
  }
}
save()
console.log(`Uploaded ${uploaded}; ${Object.keys(credits).length}/${products.length} products have photos.`)
if (failed.length) console.log(`Failed:\n  ${failed.join('\n  ')}`)
