import { useState, type FormEvent } from 'react'
import { addressSchema, INDIAN_STATES, type Address } from '../../../shared/shop.ts'
import { fieldErrors } from '../../../shared/auth/rules.ts'
import { Button, Field, FormError } from '../../components/Field.tsx'
import { api, ApiError } from '../../lib/api.ts'

export function AddressForm({ onSaved, onCancel, defaultName }: { onSaved: (list: Address[]) => void; onCancel?: () => void; defaultName?: string }) {
  const [f, setF] = useState({ fullName: defaultName ?? '', phone: '', line1: '', line2: '', city: '', state: '', pincode: '' })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string>()
  const [busy, setBusy] = useState(false)
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF((x) => ({ ...x, [k]: e.target.value }))

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const check = addressSchema.safeParse(f)
    if (!check.success) return setErrors(fieldErrors(check.error))
    setErrors({})
    setBusy(true)
    try {
      const r = await api<{ addresses: Address[] }>('addresses', { body: { ...f, isDefault: true } })
      onSaved(r.addresses)
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.fields).length) setErrors(err.fields)
      else setFormError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <FormError message={formError} />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Full name" autoComplete="name" value={f.fullName} onChange={set('fullName')} error={errors.fullName} />
        <Field label="Mobile number" type="tel" inputMode="tel" autoComplete="tel" value={f.phone} onChange={set('phone')} error={errors.phone} placeholder="98765 43210" />
      </div>
      <Field label="House / flat number and street" autoComplete="address-line1" value={f.line1} onChange={set('line1')} error={errors.line1} />
      <Field label="Area or landmark (optional)" autoComplete="address-line2" value={f.line2} onChange={set('line2')} error={errors.line2} />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Field label="City" autoComplete="address-level2" value={f.city} onChange={set('city')} error={errors.city} />
        <div>
          <label htmlFor="addr-state" className="block text-sm font-medium">
            State
          </label>
          <select
            id="addr-state"
            value={f.state}
            onChange={set('state')}
            autoComplete="address-level1"
            aria-invalid={errors.state ? true : undefined}
            className={`mt-1.5 w-full rounded-full border bg-paper px-4 py-2.5 text-[15px] ${errors.state ? 'border-red-500' : 'border-neutral-300'}`}
          >
            <option value="">Choose…</option>
            {INDIAN_STATES.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
          {errors.state && <p className="mt-1.5 text-sm text-red-600">{errors.state}</p>}
        </div>
        <Field label="PIN code" inputMode="numeric" autoComplete="postal-code" maxLength={6} value={f.pincode} onChange={set('pincode')} error={errors.pincode} />
      </div>
      <p className="text-xs text-neutral-500">This is a demo: nothing is shipped. Please use a made-up address.</p>
      <div className="flex gap-3">
        <Button type="submit" loading={busy}>
          Save address
        </Button>
        {onCancel && (
          <Button type="button" variant="secondary" onClick={onCancel}>
            Cancel
          </Button>
        )}
      </div>
    </form>
  )
}
