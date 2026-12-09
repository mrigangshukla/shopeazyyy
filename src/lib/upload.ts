// Uploads one photo: our API signs it, the file goes straight to Cloudinary, then our API checks it.
import { checkImageFile, type UploadKind } from '../../shared/market.ts'
import { api, ApiError } from './api.ts'

export async function uploadImage(file: File, kind: UploadKind): Promise<string> {
  const problem = checkImageFile(file)
  if (problem) throw new ApiError(400, problem)
  const signed = await api<{ url: string; fields: Record<string, string>; publicId: string }>('uploads/sign', { body: { kind } })
  const form = new FormData()
  for (const [k, v] of Object.entries(signed.fields)) form.append(k, v)
  form.append('file', file)
  let res: Response
  try {
    res = await fetch(signed.url, { method: 'POST', body: form })
  } catch {
    throw new ApiError(0, 'The photo could not be uploaded. Check your connection and try again.')
  }
  if (!res.ok) {
    const msg = ((await res.json().catch(() => ({}))) as { error?: { message?: string } }).error?.message ?? ''
    throw new ApiError(res.status, /format/i.test(msg) ? 'Please choose a JPG, PNG or WebP photo.' : 'The photo could not be uploaded. Please try another one.')
  }
  const done = await api<{ url: string }>('uploads/confirm', { body: { publicId: signed.publicId } })
  return done.url
}
