// Shrinks a photo the customer picked for photo search to a small JPEG data: URL before it's sent.
// Nothing is uploaded or stored here: the data URL lives in memory until the message is sent.
import { MAX_PHOTO_CHARS, PHOTO_MAX_SIDE } from '../../shared/photo.ts'

export class PhotoError extends Error {}

export async function shrinkPhoto(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) throw new PhotoError('Choose a photo (JPEG, PNG or WebP).')
  if (file.size > 20 * 1024 * 1024) throw new PhotoError('That photo is too large. Try one under 20 MB.')
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file)
  } catch {
    throw new PhotoError("Couldn't open that photo. Try a JPEG or PNG.")
  }
  const scale = Math.min(1, PHOTO_MAX_SIDE / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(bitmap.width * scale))
  canvas.height = Math.max(1, Math.round(bitmap.height * scale))
  const g = canvas.getContext('2d')
  if (!g) throw new PhotoError("Couldn't open that photo.")
  // White behind transparent PNGs, since JPEG has no transparency.
  g.fillStyle = '#fff'
  g.fillRect(0, 0, canvas.width, canvas.height)
  g.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  for (const quality of [0.82, 0.65, 0.5]) {
    const url = canvas.toDataURL('image/jpeg', quality)
    if (url.length <= MAX_PHOTO_CHARS) return url
  }
  throw new PhotoError('That photo is too large.')
}
