// The camera button for photo search (chat composer and the Ask AI search bar). Opens the file
// picker (on phones: camera or gallery), shrinks the photo and hands back a JPEG data: URL.
import { useRef, useState } from 'react'
import { PhotoError, shrinkPhoto } from '../lib/photo.ts'

export function PhotoButton({ onPhoto, onError, disabled, className = '' }: {
  onPhoto: (dataUrl: string) => void
  onError: (message: string) => void
  disabled?: boolean
  className?: string
}) {
  const file = useRef<HTMLInputElement>(null)
  const [working, setWorking] = useState(false)
  const pick = async (f: File | undefined) => {
    if (!f) return
    setWorking(true)
    try {
      onPhoto(await shrinkPhoto(f))
    } catch (err) {
      onError(err instanceof PhotoError ? err.message : "Couldn't open that photo.")
    } finally {
      setWorking(false)
      if (file.current) file.current.value = ''
    }
  }
  return (
    <>
      <input ref={file} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => void pick(e.target.files?.[0])} />
      <button
        type="button" onClick={() => file.current?.click()} disabled={disabled || working}
        className={`grid place-items-center rounded-full disabled:opacity-40 ${className}`}
        aria-label="Search with a photo" title="Search with a photo"
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
          <path d="M4 8h3l2-3h6l2 3h3v11H4z" /><circle cx="12" cy="13" r="3.5" />
        </svg>
      </button>
    </>
  )
}
