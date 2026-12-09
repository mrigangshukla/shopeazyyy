// Cloudinary image URLs. Stored URLs have no transformation; add one when displaying.

export function cloudinaryUrl(cloudName: string, publicId: string): string {
  return `https://res.cloudinary.com/${cloudName}/image/upload/${publicId}`
}

/** Inserts a delivery transformation, e.g. sized(url, 400) → auto format, auto quality, 400px wide. */
export function sized(url: string, width: number): string {
  if (!url.includes('/image/upload/')) return url
  return url.replace('/image/upload/', `/image/upload/f_auto,q_auto,c_limit,w_${width}/`)
}
