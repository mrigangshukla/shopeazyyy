import type { ReactNode } from 'react'

/** Split layout for sign-in and sign-up: an editorial panel on the left (hidden on phones), the form on the right. */
export function AuthShell({ title, subtitle, children, aside }: { title: string; subtitle?: ReactNode; children: ReactNode; aside: { quote: string; note: string } }) {
  return (
    <div className="mx-auto grid min-h-[calc(100vh-4rem)] max-w-7xl lg:grid-cols-2">
      <section className="relative hidden overflow-hidden bg-ink p-12 text-paper lg:flex lg:flex-col lg:justify-between" aria-hidden>
        <div className="absolute -right-24 -top-24 h-80 w-80 rounded-full bg-saffron/25 blur-3xl" />
        <div className="absolute -bottom-32 -left-16 h-96 w-96 rounded-full bg-saffron/10 blur-3xl" />
        <p className="relative text-xs uppercase tracking-[0.3em] text-saffron">ShopEazyyy</p>
        <div className="relative">
          <p className="font-display text-5xl font-light leading-tight">{aside.quote}</p>
          <p className="mt-6 max-w-sm text-neutral-400">{aside.note}</p>
        </div>
        <p className="relative text-sm text-neutral-500">240 products · 9 independent shops · Sylvie, on chat or call</p>
      </section>
      <section className="flex items-center justify-center px-4 py-12 sm:px-8">
        <div className="w-full max-w-md">
          <h1 className="font-display text-4xl font-light">{title}</h1>
          {subtitle && <div className="mt-3 text-neutral-600">{subtitle}</div>}
          <div className="mt-8">{children}</div>
        </div>
      </section>
    </div>
  )
}
