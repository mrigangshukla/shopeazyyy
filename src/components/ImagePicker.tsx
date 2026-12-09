import { useEffect, useId, useRef, useState } from 'react'
import { sized } from '../../shared/images.ts'
import type { UploadKind } from '../../shared/market.ts'
import { uploadImage } from '../lib/upload.ts'

/**
 * Pick and upload up to `max` photos. The first photo is the main one.
 * `value` holds the uploaded URLs; files upload as soon as they're chosen.
 */
export function ImagePicker({ kind, value, onChange, max, label, error, onBusy }: {
  kind: UploadKind; value: string[]; onChange: (urls: string[]) => void; max: number; label: string; error?: string; onBusy?: (busy: boolean) => void
}) {
  const id = useId()
  const input = useRef<HTMLInputElement>(null)
  const [pending, setPending] = useState(0)
  const [problem, setProblem] = useState<string | null>(null)
  // latest list, so uploads finishing one after another don't overwrite each other
  const latest = useRef(value)
  useEffect(() => {
    latest.current = value
  }, [value])

  const pick = async (files: FileList | null) => {
    if (!files?.length) return
    setProblem(null)
    const room = max - latest.current.length
    const chosen = [...files].slice(0, room)
    if (files.length > room) setProblem(`You can add up to ${max} photos.`)
    setPending((n) => n + chosen.length)
    onBusy?.(true)
    await Promise.all(
      chosen.map(async (f) => {
        try {
          const url = await uploadImage(f, kind)
          latest.current = [...latest.current, url]
          onChange(latest.current)
        } catch (err) {
          setProblem((err as Error).message)
        } finally {
          setPending((n) => n - 1)
        }
      }),
    )
    onBusy?.(false)
    if (input.current) input.current.value = ''
  }

  const remove = (url: string) => onChange(value.filter((u) => u !== url))
  const makeMain = (url: string) => onChange([url, ...value.filter((u) => u !== url)])
  const message = problem ?? error

  return (
    <div>
      <p id={`${id}-label`} className="text-sm font-medium">
        {label}
      </p>
      <ul className="mt-2 flex flex-wrap gap-3" aria-labelledby={`${id}-label`}>
        {value.map((url, i) => (
          <li key={url} className="relative">
            <img src={sized(url, 240)} alt={`Photo ${i + 1}`} className="h-28 w-24 rounded-lg bg-mist object-cover" />
            {max > 1 && i === 0 && <span className="absolute left-1 top-1 rounded bg-ink px-1.5 py-0.5 text-[10px] font-medium text-paper">Main</span>}
            <div className="mt-1 flex gap-2 text-xs">
              {max > 1 && i > 0 && (
                <button type="button" onClick={() => makeMain(url)} className="underline">
                  Make main
                </button>
              )}
              <button type="button" onClick={() => remove(url)} className="text-red-700 underline" aria-label={`Remove photo ${i + 1}`}>
                Remove
              </button>
            </div>
          </li>
        ))}
        {Array.from({ length: pending }, (_, i) => (
          <li key={`p${i}`} className="grid h-28 w-24 animate-pulse place-items-center rounded-lg bg-mist text-xs text-neutral-500">
            Uploading…
          </li>
        ))}
        {value.length + pending < max && (
          <li>
            <label htmlFor={id} className="grid h-28 w-24 cursor-pointer place-items-center rounded-lg border-2 border-dashed border-neutral-300 text-center text-xs text-neutral-600 hover:border-ink focus-within:border-ink">
              <span>
                <span className="block text-2xl leading-none" aria-hidden>
                  +
                </span>
                Add photo
              </span>
              <input id={id} ref={input} type="file" accept="image/jpeg,image/png,image/webp" multiple={max > 1} className="sr-only" onChange={(e) => pick(e.target.files)} />
            </label>
          </li>
        )}
      </ul>
      <p className="mt-2 text-xs text-neutral-500">JPG, PNG or WebP, up to 5 MB each. Only upload photos you took or have the right to use.</p>
      {message && (
        <p className="mt-1 text-sm text-red-600" role="alert">
          {message}
        </p>
      )}
    </div>
  )
}
