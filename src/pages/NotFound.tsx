import { Link } from 'react-router'
import { useTitle } from '../lib/title.ts'

export function NotFound() {
  useTitle('Page not found')
  return (
    <div className="mx-auto flex max-w-xl flex-col items-start px-4 py-24 sm:px-6">
      <p className="text-xs uppercase tracking-[0.3em] text-saffron-ink">404</p>
      <h1 className="mt-2 font-display text-5xl font-light">This page wandered off.</h1>
      <p className="mt-4 text-neutral-600">The link may be old, or the product may no longer be listed.</p>
      <div className="mt-8 flex gap-3">
        <Link to="/" className="rounded-lg bg-ink px-5 py-2.5 font-medium text-paper hover:bg-charcoal">
          Go home
        </Link>
        <Link to="/shop" className="rounded-lg border border-neutral-300 px-5 py-2.5 font-medium hover:border-ink">
          Browse the shop
        </Link>
      </div>
    </div>
  )
}
