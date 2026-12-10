import { useState, type FormEvent } from 'react'
import { shopSchema, type SellerShop } from '../../../shared/market.ts'
import { fieldErrors } from '../../../shared/auth/rules.ts'
import { Button, Field, FormError } from '../../components/Field.tsx'
import { ImagePicker } from '../../components/ImagePicker.tsx'
import { api, ApiError } from '../../lib/api.ts'

/** Opens a shop (no `shop`) or edits its details. */
export function ShopForm({ shop, onSaved }: { shop?: SellerShop; onSaved: (s: SellerShop) => void }) {
  const [f, setF] = useState({ name: shop?.name ?? '', city: shop?.city ?? '', description: shop?.description ?? '' })
  const [logo, setLogo] = useState<string[]>(shop?.logo ? [shop.logo] : [])
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string>()
  const [busy, setBusy] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [saved, setSaved] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setSaved(false)
    const input = { ...f, logo: logo[0] ?? null }
    const check = shopSchema.safeParse(input)
    if (!check.success) return setErrors(fieldErrors(check.error))
    setErrors({})
    setFormError(undefined)
    setBusy(true)
    try {
      const r = await api<{ shop: SellerShop }>('seller/shop', { body: input })
      setSaved(true)
      onSaved(r.shop)
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.fields).length) setErrors(err.fields)
      else setFormError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-5">
      <FormError message={formError} />
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
        <Field label="Shop name" value={f.name} maxLength={40} onChange={(e) => setF({ ...f, name: e.target.value })} error={errors.name} placeholder="e.g. Chai Corner Prints" />
        <Field label="City" value={f.city} maxLength={40} onChange={(e) => setF({ ...f, city: e.target.value })} error={errors.city} placeholder="e.g. Indore" />
      </div>
      <div>
        <label htmlFor="shop-about" className="block text-sm font-medium">
          About your shop
        </label>
        <textarea
          id="shop-about"
          rows={3}
          maxLength={300}
          value={f.description}
          onChange={(e) => setF({ ...f, description: e.target.value })}
          aria-invalid={errors.description ? true : undefined}
          className={`mt-1.5 w-full rounded-lg border bg-paper px-3.5 py-2.5 text-[15px] ${errors.description ? 'border-red-500' : 'border-neutral-300'}`}
          placeholder="What you sell and what makes it special, in a sentence or two."
        />
        {errors.description && <p className="mt-1.5 text-sm text-red-600">{errors.description}</p>}
      </div>
      <ImagePicker kind="seller_logo" label="Logo (optional)" max={1} value={logo} onChange={setLogo} onBusy={setUploading} error={errors.logo} />
      <div className="flex items-center gap-4">
        <Button type="submit" loading={busy} disabled={uploading}>
          {shop ? 'Save shop details' : 'Open my shop'}
        </Button>
        {saved && shop && <span className="text-sm text-green-700">Saved.</span>}
      </div>
    </form>
  )
}
