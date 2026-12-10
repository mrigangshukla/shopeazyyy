// "Check delivery" by PIN code on the product page. Remembers the last PIN code on this device.
import { useState, type FormEvent } from 'react'
import { deliveryDay, estimateDelivery, PINCODE_RE, type Estimate } from '../../shared/delivery.ts'

const KEY = 'shopeazyyy.pincode'

export function PinCheck() {
  const [pin, setPin] = useState(() => localStorage.getItem(KEY) ?? '')
  const [result, setResult] = useState<Estimate | null>(() => {
    const saved = localStorage.getItem(KEY)
    return saved ? estimateDelivery(saved) : null
  })
  const [bad, setBad] = useState(false)

  const check = (e: FormEvent) => {
    e.preventDefault()
    const p = pin.trim()
    const r = estimateDelivery(p)
    setBad(!r)
    setResult(r)
    if (r) localStorage.setItem(KEY, p)
  }

  return (
    <div className="mt-2">
      <form onSubmit={check} className="flex max-w-xs gap-2">
        <label htmlFor="pincode" className="sr-only">Delivery PIN code</label>
        <input
          id="pincode" inputMode="numeric" autoComplete="postal-code" maxLength={6} placeholder="Enter PIN code"
          value={pin} onChange={(e) => { setPin(e.target.value.replace(/\D/g, '')); setBad(false) }}
          aria-invalid={bad} aria-describedby="pincode-result"
          className="h-9 min-w-0 flex-1 rounded-full border border-neutral-300 bg-paper px-3.5 text-sm outline-none focus:border-ink"
        />
        <button type="submit" disabled={!PINCODE_RE.test(pin)} className="h-9 rounded-full bg-ink px-4 text-sm font-medium text-paper disabled:opacity-40">Check</button>
      </form>
      <p id="pincode-result" className="mt-1.5 text-sm" aria-live="polite">
        {bad && <span className="text-red-700">Enter a 6-digit PIN code.</span>}
        {result && (
          <>
            Usually delivered by <strong>{deliveryDay(result.by)}</strong>
            {result.city ? ` in ${result.city}` : result.zone === 'remote' ? ' (remote area)' : ''}.{' '}
            <span className="text-neutral-500">In this demo, orders arrive in about 10 minutes.</span>
          </>
        )}
      </p>
    </div>
  )
}
