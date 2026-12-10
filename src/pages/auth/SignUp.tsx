import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { signUpSchema, fieldErrors } from '../../../shared/auth/rules.ts'
import { useAuth } from '../../auth/context.ts'
import { Button, Field, FormError } from '../../components/Field.tsx'
import { ApiError } from '../../lib/api.ts'
import { AuthShell } from './AuthShell.tsx'
import { safeNext } from './next.ts'
import { useTitle } from '../../lib/title.ts'

export function SignUp() {
  useTitle('Create an account')
  const { signUp } = useAuth()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const next = safeNext(params.get('next'))
  const [form, setForm] = useState({ username: '', email: '', password: '', name: '', phone: '' })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string>()
  const [busy, setBusy] = useState(false)

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => {
    setForm((f) => ({ ...f, [k]: e.target.value }))
    if (errors[k]) setErrors(({ [k]: _drop, ...rest }) => rest)
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    setFormError(undefined)
    // Same rules as the server, so most mistakes show instantly.
    const check = signUpSchema.safeParse(form)
    if (!check.success) return setErrors(fieldErrors(check.error))
    setBusy(true)
    try {
      await signUp({ ...form, name: form.name || undefined, phone: form.phone || undefined })
      navigate(next, { replace: true })
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.fields).length) setErrors(err.fields)
      else setFormError(err instanceof Error ? err.message : 'Something went wrong.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthShell
      title="Create your account"
      subtitle={
        <>
          Already have one?{' '}
          <Link to={`/signin${next !== '/' ? `?next=${encodeURIComponent(next)}` : ''}`} className="font-medium text-ink underline underline-offset-4">
            Sign in
          </Link>
        </>
      }
      aside={{ quote: 'Nine little shops. One easy checkout.', note: 'Save your addresses, track orders, and let Sylvie remember your size so you don’t have to.' }}
    >
      <form onSubmit={submit} className="space-y-5" noValidate>
        <FormError message={formError} />
        <Field label="Username" autoComplete="username" value={form.username} onChange={set('username')} error={errors.username} hint="Letters, numbers, dots and underscores." required />
        <Field label="Email" type="email" autoComplete="email" value={form.email} onChange={set('email')} error={errors.email} hint="Used to look up your orders. We never send emails." required />
        <Field
          label="Password"
          type="password"
          autoComplete="new-password"
          value={form.password}
          onChange={set('password')}
          error={errors.password}
          hint="At least 8 characters. This is a demo site: please don't reuse a real password."
          required
        />
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          <Field label="Name (optional)" autoComplete="name" value={form.name} onChange={set('name')} error={errors.name} />
          <Field label="Mobile (optional)" type="tel" autoComplete="tel" inputMode="tel" value={form.phone} onChange={set('phone')} error={errors.phone} placeholder="98765 43210" />
        </div>
        <Button type="submit" loading={busy} className="w-full">
          Create account
        </Button>
        <p className="text-xs text-neutral-500">
          By signing up you agree that this is a demo. Read how we handle your data in our{' '}
          <Link to="/privacy" className="underline underline-offset-2">
            privacy note
          </Link>
          .
        </p>
      </form>
    </AuthShell>
  )
}
