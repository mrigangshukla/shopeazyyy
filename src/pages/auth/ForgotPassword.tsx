import { Link } from 'react-router'
import { AuthShell } from './AuthShell.tsx'
import { useTitle } from '../../lib/title.ts'

/** No emails are sent, so forgotten passwords are reset by the store admin. */
export function ForgotPassword() {
  useTitle('Forgot password')
  return (
    <AuthShell
      title="Forgot your password?"
      aside={{ quote: 'Happens to the best of us.', note: 'Our support team can set a new password for you.' }}
    >
      <div className="space-y-5 text-neutral-700">
        <p>ShopEazyyy doesn't send emails, so there's no reset link. Instead, our support team can reset it for you:</p>
        <ol className="list-decimal space-y-2 pl-5">
          <li>Open the chat with Sylvie (bottom-right on any page) and say you've forgotten your password.</li>
          <li>Tell her your username and the email on your account. She'll raise a ticket and give you a ticket number and a private PIN.</li>
          <li>Once support has checked your details, <Link to="/tickets/lookup" className="underline">open your ticket</Link> with that number and PIN to see your temporary password. Change it in your account afterwards.</li>
        </ol>
        <p className="text-sm text-neutral-500">Just exploring? Sign in with one of the demo accounts instead.</p>
        <Link to="/signin" className="inline-block font-medium text-ink underline underline-offset-4">
          Back to sign in
        </Link>
      </div>
    </AuthShell>
  )
}
