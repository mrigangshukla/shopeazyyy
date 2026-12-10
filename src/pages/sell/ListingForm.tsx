import { useState, type FormEvent, type ReactNode } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router'
import { COMMISSION, listingSchema, MAX_LISTING_PHOTOS, MAX_VARIANTS, STORE_CATEGORIES } from '../../../shared/market.ts'
import { useAuth } from '../../auth/context.ts'
import { Button, Field, FormError } from '../../components/Field.tsx'
import { ImagePicker } from '../../components/ImagePicker.tsx'
import { api, ApiError } from '../../lib/api.ts'
import { formatINR } from '../../lib/format.ts'
import { useApi } from '../../lib/useApi.ts'
import { useTitle } from '../../lib/title.ts'

interface VariantRow { key: string; id?: string; color: string; size: string; option: string; priceDelta: string; stock: string }
interface Loaded {
  id: string; slug: string; name: string; categoryId: string; type: string; brand: string; description: string; mrp: number; price: number
  optionLabel: string | null; tags: string[]; images: string[]; paused: boolean; hidden: boolean
  variants: { id: string; color: string | null; size: string | null; option: string | null; priceDelta: number; stock: number }[]
}

let keySeq = 0
const blankVariant = (): VariantRow => ({ key: `n${++keySeq}`, color: '', size: '', option: '', priceDelta: '0', stock: '' })

export function ListingForm() {
  const { user, loading } = useAuth()
  const { id } = useParams()
  useTitle(id ? 'Edit listing' : 'New listing')
  const existing = useApi<{ listing: Loaded }>(user && id ? `seller/listings/${id}` : null)
  if (loading) return null
  if (!user) return <Navigate to="/signin?next=/sell" replace />
  if (id && existing.error) return <p className="mx-auto max-w-3xl px-4 py-16 text-red-700">{existing.error.message}</p>
  if (id && !existing.data) return <div className="mx-auto max-w-3xl px-4 py-16 text-neutral-500">Loading listing…</div>
  return <Form key={id ?? 'new'} listing={existing.data?.listing} />
}

function Form({ listing }: { listing?: Loaded }) {
  const navigate = useNavigate()
  const [f, setF] = useState({
    name: listing?.name ?? '', categoryId: listing?.categoryId ?? '', type: listing?.type ?? '', brand: listing?.brand ?? '',
    description: listing?.description ?? '', mrp: listing ? String(listing.mrp) : '', price: listing ? String(listing.price) : '',
    optionLabel: listing?.optionLabel ?? '', tags: listing?.tags.join(', ') ?? '',
  })
  const [images, setImages] = useState<string[]>(listing?.images ?? [])
  const [variants, setVariants] = useState<VariantRow[]>(
    listing?.variants.length
      ? listing.variants.map((v) => ({ key: v.id, id: v.id, color: v.color ?? '', size: v.size ?? '', option: v.option ?? '', priceDelta: String(v.priceDelta), stock: String(v.stock) }))
      : [blankVariant()],
  )
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string>()
  const [busy, setBusy] = useState(false)
  const [uploading, setUploading] = useState(false)
  // an error goes away as soon as its field is edited
  const clear = (...keys: string[]) => setErrors((e) => (keys.some((k) => k in e) ? Object.fromEntries(Object.entries(e).filter(([k]) => !keys.includes(k))) : e))
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    setF({ ...f, [k]: e.target.value })
    clear(k)
  }
  const setVariant = (key: string, patch: Partial<VariantRow>) => {
    const i = variants.findIndex((v) => v.key === key)
    setVariants((vs) => vs.map((v) => (v.key === key ? { ...v, ...patch } : v)))
    clear('variants', ...Object.keys(patch).map((k) => `variants.${i}.${k}`), `variants.${i}.priceDelta`)
  }
  const changeImages = (urls: string[]) => {
    setImages(urls)
    clear('images')
  }
  const showOption = Boolean(f.optionLabel.trim()) || variants.some((v) => v.option)

  const input = () => ({
    ...f,
    optionLabel: f.optionLabel || null,
    tags: f.tags.split(',').map((t) => t.trim()).filter(Boolean),
    images,
    variants: variants.map((v) => ({ id: v.id, color: v.color || null, size: v.size || null, option: v.option || null, priceDelta: v.priceDelta || '0', stock: v.stock })),
  })

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setFormError(undefined)
    const check = listingSchema.safeParse(input())
    if (!check.success) {
      const out: Record<string, string> = {}
      for (const i of check.error.issues) out[i.path.join('.')] ??= i.message
      setErrors(out)
      setFormError('Please fix the highlighted fields.')
      return
    }
    setErrors({})
    setBusy(true)
    try {
      const r = await api<{ id: string; slug: string }>(listing ? `seller/listings/${listing.id}` : 'seller/listings', { body: input() })
      navigate(listing ? '/sell' : `/p/${r.slug}?listed=1`)
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.fields).length) setErrors(err.fields)
      setFormError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const price = Number(f.price) || 0
  const mrp = Number(f.mrp) || 0
  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <Link to="/sell" className="text-sm text-neutral-600 underline underline-offset-4 hover:text-ink">
        ← Seller dashboard
      </Link>
      <h1 className="mt-4 font-display text-4xl font-light">{listing ? 'Edit listing' : 'New listing'}</h1>
      {listing?.hidden && <p className="mt-4 rounded-lg bg-red-50 p-4 text-sm text-red-700">The store took this listing down. You can still edit it, but it won't be shown.</p>}
      {!listing && <p className="mt-2 text-neutral-600">It goes on sale as soon as you save it.</p>}

      <form onSubmit={submit} noValidate className="mt-8 space-y-8">
        <Section title="Photos">
          <ImagePicker kind="listing" label={`Up to ${MAX_LISTING_PHOTOS} photos. The first is the main one.`} max={MAX_LISTING_PHOTOS} value={images} onChange={changeImages} onBusy={setUploading} error={errors.images} />
        </Section>

        <Section title="About the product">
          <Field label="Product name" value={f.name} maxLength={80} onChange={set('name')} error={errors.name} placeholder="e.g. Hand-block Printed Cotton Kurta" />
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-3">
            <div>
              <label htmlFor="l-cat" className="block text-sm font-medium">
                Category
              </label>
              <select id="l-cat" value={f.categoryId} onChange={set('categoryId')} aria-invalid={errors.categoryId ? true : undefined} className={`mt-1.5 w-full rounded-lg border bg-paper px-3 py-2.5 text-[15px] ${errors.categoryId ? 'border-red-500' : 'border-neutral-300'}`}>
                <option value="">Choose…</option>
                {STORE_CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              {errors.categoryId && <p className="mt-1.5 text-sm text-red-600">{errors.categoryId}</p>}
            </div>
            <Field label="Kind of product" value={f.type} maxLength={40} onChange={set('type')} error={errors.type} placeholder="e.g. Kurta" />
            <Field label="Brand" value={f.brand} maxLength={40} onChange={set('brand')} error={errors.brand} />
          </div>
          <div>
            <label htmlFor="l-desc" className="block text-sm font-medium">
              Description
            </label>
            <textarea id="l-desc" rows={5} maxLength={2000} value={f.description} onChange={set('description')} aria-invalid={errors.description ? true : undefined} className={`mt-1.5 w-full rounded-lg border bg-paper px-3.5 py-2.5 text-[15px] ${errors.description ? 'border-red-500' : 'border-neutral-300'}`} />
            {errors.description && <p className="mt-1.5 text-sm text-red-600">{errors.description}</p>}
          </div>
          <Field label="Search words (optional)" value={f.tags} onChange={set('tags')} error={errors.tags} hint="Separate with commas, e.g. cotton, festive, summer" />
        </Section>

        <Section title="Price">
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            <Field label="MRP (₹)" inputMode="numeric" value={f.mrp} onChange={(e) => {
                setF({ ...f, mrp: e.target.value.replace(/\D/g, '') })
                clear('mrp', 'price')
              }} error={errors.mrp} />
            <Field label="Selling price (₹)" inputMode="numeric" value={f.price} onChange={(e) => {
                setF({ ...f, price: e.target.value.replace(/\D/g, '') })
                clear('price')
              }} error={errors.price} />
          </div>
          {price > 0 && mrp >= price && (
            <p className="text-sm text-neutral-600">
              Shoppers see {formatINR(price)}
              {mrp > price && ` (${Math.round(((mrp - price) / mrp) * 100)}% off)`}. You earn {formatINR(Math.round(price * (1 - COMMISSION)))} per sale after the {COMMISSION * 100}% commission.
            </p>
          )}
        </Section>

        <Section title="Variants and stock">
          <p className="text-sm text-neutral-600">One row per thing a shopper can pick, such as Black / M. A product with no choices needs one row with just its stock.</p>
          <Field label="Other option name (optional)" value={f.optionLabel} maxLength={20} onChange={set('optionLabel')} error={errors.optionLabel} hint="For choices other than colour and size, e.g. Storage, Capacity, Shade" className="sm:max-w-xs" />
          {errors.variants && <p className="text-sm text-red-600">{errors.variants}</p>}
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-sm">
              <thead className="text-left text-neutral-500">
                <tr>
                  <th className="pb-2 pr-2 font-medium">Colour</th>
                  <th className="pb-2 pr-2 font-medium">Size</th>
                  {showOption && <th className="pb-2 pr-2 font-medium">{f.optionLabel || 'Option'}</th>}
                  <th className="pb-2 pr-2 font-medium">Price change (₹)</th>
                  <th className="pb-2 pr-2 font-medium">Stock</th>
                  <th className="pb-2" aria-label="Remove" />
                </tr>
              </thead>
              <tbody>
                {variants.map((v, i) => {
                  const err = (k: string) => errors[`variants.${i}.${k}`]
                  const cell = (k: 'color' | 'size' | 'option' | 'priceDelta' | 'stock', label: string, numeric = false) => (
                    <td className="pb-2 pr-2 align-top">
                      <input
                        aria-label={`${label}, row ${i + 1}`}
                        inputMode={numeric ? 'numeric' : undefined}
                        value={v[k]}
                        onChange={(e) => setVariant(v.key, { [k]: k === 'stock' ? e.target.value.replace(/\D/g, '') : k === 'priceDelta' ? e.target.value.replace(/[^\d-]/g, '') : e.target.value })}
                        aria-invalid={err(k) ? true : undefined}
                        className={`w-full rounded-lg border px-2.5 py-2 ${err(k) ? 'border-red-500' : 'border-neutral-300'}`}
                      />
                      {err(k) && <span className="mt-1 block text-xs text-red-600">{err(k)}</span>}
                    </td>
                  )
                  return (
                    <tr key={v.key}>
                      {cell('color', 'Colour')}
                      {cell('size', 'Size')}
                      {showOption && cell('option', f.optionLabel || 'Option')}
                      {cell('priceDelta', 'Price change', true)}
                      {cell('stock', 'Stock', true)}
                      <td className="pb-2 align-top">
                        {variants.length > 1 && (
                          <button type="button" onClick={() => setVariants((vs) => vs.filter((x) => x.key !== v.key))} className="px-2 py-2 text-red-700 underline" aria-label={`Remove row ${i + 1}`}>
                            Remove
                          </button>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          {variants.length < MAX_VARIANTS && (
            <button type="button" onClick={() => setVariants((vs) => [...vs, blankVariant()])} className="text-sm underline underline-offset-4">
              + Add a variant
            </button>
          )}
        </Section>

        <FormError message={formError} />
        <div className="flex gap-3">
          <Button type="submit" loading={busy} disabled={uploading}>
            {uploading ? 'Waiting for photos…' : listing ? 'Save changes' : 'Publish listing'}
          </Button>
          <Link to="/sell" className="rounded-lg px-5 py-2.5 text-[15px] underline">
            Cancel
          </Link>
        </div>
      </form>
    </div>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="min-w-0 space-y-5 rounded-2xl border border-neutral-200 p-6">
      <legend className="px-2 text-lg font-medium">{title}</legend>
      {children}
    </fieldset>
  )
}
