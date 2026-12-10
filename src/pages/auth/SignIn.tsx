import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { useAuth } from '../../auth/context.ts'
import { Button, Field, FormError } from '../../components/Field.tsx'
import { ApiError } from '../../lib/api.ts'
import { AuthShell } from './AuthShell.tsx'
import { safeNext } from './next.ts'
import { useTitle } from '../../lib/title.ts'

// Shared demo logins; their data resets every night at 03:00 IST.
const DEMO = [
  { username: 'priya', name: 'Priya', about: 'Mumbai · fashion & beauty' },
  { username: 'rahul', name: 'Rahul', about: 'Bengaluru · gadgets & sport' },
  { username: 'ananya', name: 'Ananya', about: 'Chennai · home & books' },
]
const DEMO_PASSWORD = 'demo1234'

export function SignIn() {
  useTitle('Sign in')
  const { signIn } = useAuth()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const next = safeNext(params.get('next'))
  const [identifier, setIdentifier] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<ApiError | null>(null)
  const [busy, setBusy] = useState<string | null>(null)

  async function go(id: string, pw: string, key: string) {
    setBusy(key)
    setError(null)
    try {
      await signIn(id, pw)
      navigate(next, { replace: true })
    } catch (err) {
      setError(err instanceof ApiError ? err : new ApiError(0, 'Something went wrong.'))
    } finally {
      setBusy(null)
    }
  }

  const submit = (e: FormEvent) => {
    e.preventDefault()
    go(identifier, password, 'form')
  }

  return (
    <AuthShell
      title="Welcome back"
      subtitle={
        <>
          New here?{' '}
          <Link to={`/signup${next !== '/' ? `?next=${encodeURIComponent(next)}` : ''}`} className="font-medium text-ink underline underline-offset-4">
            Create an account
          </Link>
        </>
      }
      aside={{ quote: 'Shop the way you talk.', note: 'Ask Sylvie for a kurta under ₹1,500 or where your order is. She replies in English or Hinglish.' }}
    >
      <form onSubmit={submit} className="space-y-5" noValidate>
        <FormError message={error?.fields && Object.keys(error.fields).length ? undefined : error?.message} />
        <Field label="Username or email" autoComplete="username" value={identifier} onChange={(e) => setIdentifier(e.target.value)} error={error?.fields.identifier} required />
        <div>
          <Field label="Password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} error={error?.fields.password} required />
          <Link to="/forgot-password" className="mt-2 inline-block text-sm text-neutral-600 underline underline-offset-4 hover:text-ink">
            Forgot password?
          </Link>
        </div>
        <Button type="submit" loading={busy === 'form'} className="w-full">
          Sign in
        </Button>
      </form>

      <div className="mt-10">
        <div className="flex items-center gap-3 text-xs uppercase tracking-widest text-neutral-500">
          <span className="h-px flex-1 bg-neutral-200" />
          or try a demo account
          <span className="h-px flex-1 bg-neutral-200" />
        </div>
        <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-3">
          {DEMO.map((d) => (
            <button
              key={d.username}
              type="button"
              onClick={() => go(d.username, DEMO_PASSWORD, d.username)}
              disabled={busy !== null}
              className="rounded-lg border border-neutral-300 px-3 py-2.5 text-left transition hover:border-ink disabled:opacity-60"
            >
              <span className="block text-sm font-medium">{busy === d.username ? 'Signing in…' : d.name}</span>
              <span className="block text-xs text-neutral-500">{d.about}</span>
            </button>
          ))}
        </div>
        <p className="mt-3 text-xs text-neutral-500">Demo accounts are shared and reset every night at 3 am IST.</p>
      </div>
    </AuthShell>
  )
}
