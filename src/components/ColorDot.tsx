import { SWATCH, tickColor } from '../lib/swatches.ts'

/** A round colour choice with a tick when picked. Colours we have no swatch for are shown by name. */
export function ColorDot({ color, on, soldOut = false, onClick }: { color: string; on: boolean; soldOut?: boolean; onClick: () => void }) {
  const hex = SWATCH[color]
  const label = `${color}${soldOut ? ' (sold out)' : ''}`
  if (!hex)
    return (
      <button type="button" onClick={onClick} aria-pressed={on} aria-label={label} className={`rounded-full px-5 py-2 text-sm ${on ? 'bg-ink text-paper' : 'bg-mist text-neutral-600 hover:bg-neutral-200'} ${soldOut ? 'line-through' : ''}`}>
        {color}
      </button>
    )
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      aria-label={label}
      title={label}
      className={`relative grid h-9 w-9 place-items-center rounded-full border border-neutral-400 transition hover:scale-110 ${on ? 'ring-2 ring-ink ring-offset-2' : ''}`}
      style={{ background: hex, color: tickColor(hex) }}
    >
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden>
        {on ? <path d="M5 12.5l4.5 4.5L19 7.5" /> : soldOut ? <path d="M4 20L20 4" /> : null}
      </svg>
    </button>
  )
}
