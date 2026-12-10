import { useState, type FormEvent } from 'react'
import { FITS, MAX_REVIEW_PHOTOS, reviewSchema } from '../../../shared/market.ts'
import type { ProductDetail, Review } from '../../../shared/shop.ts'
import { fieldErrors } from '../../../shared/auth/rules.ts'
import { useAuth } from '../../auth/context.ts'
import { Button, Field, FormError } from '../../components/Field.tsx'
import { ImagePicker } from '../../components/ImagePicker.tsx'
import { api, ApiError } from '../../lib/api.ts'
import { useApi } from '../../lib/useApi.ts'

const FIT_CATEGORIES = ['mens', 'womens', 'footwear']
type Fit = keyof typeof FITS

/** Shown only to someone whose order of this product has been delivered and who hasn't reviewed it yet. */
export function WriteReview({ p, onPosted }: { p: ProductDetail; onPosted: (r: Review) => void }) {
  const { user } = useAuth()
  const can = useApi<{ canReview: boolean; reason: string | null }>(user ? `reviews/eligibility?product=${p.id}` : null)
  const [open, setOpen] = useState(false)
  const [posted, setPosted] = useState(false)

  if (posted) return <p className="mt-6 rounded-xl bg-green-50 px-4 py-3 text-sm text-green-800">Thanks! Your review is up.</p>
  if (!can.data) return null
  if (!can.data.canReview) {
    return can.data.reason === 'not_delivered' ? <p className="mt-4 text-sm text-neutral-500">You can review this once your order has been delivered.</p> : null
  }
  if (!open) {
    return (
      <button onClick={() => setOpen(true)} className="mt-6 rounded-full bg-ink px-5 py-2.5 text-sm font-medium text-paper">
        Write a review
      </button>
    )
  }
  return (
    <ReviewForm
      p={p}
      onCancel={() => setOpen(false)}
      onPosted={(r) => {
        setPosted(true)
        onPosted(r)
      }}
    />
  )
}

function ReviewForm({ p, onCancel, onPosted }: { p: ProductDetail; onCancel: () => void; onPosted: (r: Review) => void }) {
  const [rating, setRating] = useState(0)
  const [title, setTitle] = useState('')
  const [text, setText] = useState('')
  const [fit, setFit] = useState<Fit | null>(null)
  const [images, setImages] = useState<string[]>([])
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string>()
  const [busy, setBusy] = useState(false)
  const [uploading, setUploading] = useState(false)
  const askFit = FIT_CATEGORIES.includes(p.categoryId)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const input = { productId: p.id, rating, title, body: text, fit, images }
    const check = reviewSchema.safeParse(input)
    if (!check.success) return setErrors(fieldErrors(check.error))
    setErrors({})
    setFormError(undefined)
    setBusy(true)
    try {
      const r = await api<{ review: Review }>('reviews', { body: input })
      onPosted(r.review)
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.fields).length) setErrors(err.fields)
      else setFormError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} noValidate className="mt-6 max-w-2xl space-y-5 rounded-2xl border border-neutral-200 p-6">
      <h3 className="text-lg font-medium">Your review</h3>
      <FormError message={formError} />
      <fieldset className="min-w-0">
        <legend className="text-sm font-medium">Rating</legend>
        <div className="mt-1 flex gap-1" role="radiogroup">
          {[1, 2, 3, 4, 5].map((n) => (
            <label key={n} className="cursor-pointer text-3xl leading-none">
              <input type="radio" name="rating" className="sr-only" checked={rating === n} onChange={() => setRating(n)} aria-label={`${n} star${n > 1 ? 's' : ''}`} />
              <span aria-hidden className={n <= rating ? 'text-saffron' : 'text-neutral-300'}>
                ★
              </span>
            </label>
          ))}
        </div>
        {errors.rating && <p className="mt-1 text-sm text-red-600">{errors.rating}</p>}
      </fieldset>
      <Field label="Title" value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} error={errors.title} placeholder="Sum it up in a few words" />
      <div>
        <label htmlFor="rv-body" className="block text-sm font-medium">
          Review
        </label>
        <textarea id="rv-body" rows={4} maxLength={1500} value={text} onChange={(e) => setText(e.target.value)} aria-invalid={errors.body ? true : undefined} className={`mt-1.5 w-full rounded-lg border bg-paper px-3.5 py-2.5 text-[15px] ${errors.body ? 'border-red-500' : 'border-neutral-300'}`} />
        {errors.body && <p className="mt-1.5 text-sm text-red-600">{errors.body}</p>}
      </div>
      {askFit && (
        <fieldset className="min-w-0">
          <legend className="text-sm font-medium">How does it fit? (optional)</legend>
          <div className="mt-2 flex flex-wrap gap-2">
            {(Object.keys(FITS) as Fit[]).map((k) => (
              <button key={k} type="button" aria-pressed={fit === k} onClick={() => setFit(fit === k ? null : k)} className={`rounded-full border px-3 py-1.5 text-sm ${fit === k ? 'border-ink bg-ink text-paper' : 'border-neutral-300'}`}>
                {FITS[k]}
              </button>
            ))}
          </div>
        </fieldset>
      )}
      <ImagePicker kind="review" label={`Photos (optional, up to ${MAX_REVIEW_PHOTOS})`} max={MAX_REVIEW_PHOTOS} value={images} onChange={setImages} onBusy={setUploading} error={errors.images} />
      <p className="text-xs text-neutral-500">Your review shows your first name and the first letter of your last name.</p>
      <div className="flex gap-3">
        <Button type="submit" loading={busy} disabled={uploading}>
          Post review
        </Button>
        <Button type="button" variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  )
}
