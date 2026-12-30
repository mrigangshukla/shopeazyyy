/** Colour names used in the catalogue. A seller can type any name, so a missing one is shown as text. */
export const SWATCH: Record<string, string> = {
  Black: '#111111', White: '#ffffff', Navy: '#1f2a44', Olive: '#6b7040', Grey: '#9ca3af', Maroon: '#6d1a28', 'Sky Blue': '#8ec5ff', Beige: '#e8dcc4',
  Mustard: '#d6a21e', Pink: '#f4a7bb', Teal: '#14808a', Lavender: '#c4b5fd', Peach: '#f9c4a0', Tan: '#c79a6b', Brown: '#6b4226', Red: '#d62828',
  Blue: '#2563eb', Green: '#15803d', Terracotta: '#c2593a', Sage: '#9caf88', Purple: '#7e22ce', Orange: '#f97316',
}

/** Black or white, whichever shows up better on `hex` (for the tick on a chosen colour). */
export function tickColor(hex: string): '#000000' | '#ffffff' {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.179 ? '#000000' : '#ffffff'
}
