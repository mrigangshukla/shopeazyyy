import { useState } from 'react'
import { Link, useLocation } from 'react-router'
import { REPORT_REASONS } from '../../shared/market.ts'
import { useAuth } from '../auth/context.ts'
import { api } from '../lib/api.ts'

type Reason = keyof typeof REPORT_REASONS

/** "Report photo" link that opens a small reason picker. */
export function ReportButton({ url, className = '' }: { url: string; className?: string }) {
  const { user } = useAuth()
  const location = useLocation()
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState<Reason>('inappropriate')
  const [state, setState] = useState<'idle' | 'sending' | 'done' | 'error'>('idle')

  if (state === 'done') return <span className={`text-xs text-neutral-500 ${className}`}>Thanks, reported.</span>

  return (
    <span className={`relative inline-block ${className}`}>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="text-xs text-neutral-500 underline underline-offset-2 hover:text-ink">
        Report photo
      </button>
      {open && (
        <div role="dialog" aria-label="Report this photo" className="absolute left-0 z-20 mt-2 w-64 rounded-xl border border-neutral-200 bg-paper p-4 text-sm shadow-lg">
          {!user ? (
            <p>
              <Link to={`/signin?next=${encodeURIComponent(location.pathname)}`} className="underline">
                Sign in
              </Link>{' '}
              to report a photo.
            </p>
          ) : (
            <form
              onSubmit={async (e) => {
                e.preventDefault()
                setState('sending')
                try {
                  await api('uploads/report', { body: { url, reason } })
                  setState('done')
                } catch {
                  setState('error')
                }
              }}
            >
              <fieldset className="min-w-0">
                <legend className="font-medium">What's wrong with it?</legend>
                <div className="mt-2 space-y-1.5">
                  {(Object.keys(REPORT_REASONS) as Reason[]).map((r) => (
                    <label key={r} className="flex items-center gap-2">
                      <input type="radio" name="reason" checked={reason === r} onChange={() => setReason(r)} className="accent-ink" />
                      {REPORT_REASONS[r]}
                    </label>
                  ))}
                </div>
              </fieldset>
              {state === 'error' && <p className="mt-2 text-red-600">Could not send the report. Please try again.</p>}
              <div className="mt-3 flex gap-2">
                <button disabled={state === 'sending'} className="rounded-full bg-ink px-3 py-1.5 text-paper disabled:opacity-50">
                  Report
                </button>
                <button type="button" onClick={() => setOpen(false)} className="rounded-xl px-3 py-1.5 underline">
                  Cancel
                </button>
              </div>
            </form>
          )}
        </div>
      )}
    </span>
  )
}
