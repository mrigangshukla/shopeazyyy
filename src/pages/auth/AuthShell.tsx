import type { ReactNode } from 'react'

/** Split layout for sign-in and sign-up: an editorial panel on the left (hidden on phones), the form on the right. */
export function AuthShell({ title, subtitle, children, aside }: { title: string; subtitle?: ReactNode; children: ReactNode; aside: { quote: string; note: string } }) {
  return (
    <div className="mx-auto grid max-w-7xl gap-6 px-4 py-6 sm:px-6 lg:min-h-[calc(100vh-10rem)] lg:grid-cols-2">
      <section className="hidden rounded-[32px] bg-ink p-12 text-paper lg:flex lg:flex-col lg:justify-between" aria-hidden>
        <p className="heavy text-2xl">ShopEazyyy</p>
        <div>
          <p className="heavy text-5xl uppercase xl:text-6xl">{aside.quote}</p>
          <p className="mt-6 max-w-sm text-neutral-300">{aside.note}</p>
        </div>
        <p className="text-sm text-neutral-400">240 products · 9 independent shops · Sylvie, on chat or call</p>
      </section>
      <section className="flex items-center justify-center py-6 sm:px-8">
        <div className="w-full max-w-md">
          <h1 className="page-title">{title}</h1>
          {subtitle && <div className="mt-3 text-neutral-600">{subtitle}</div>}
          <div className="mt-8">{children}</div>
        </div>
      </section>
    </div>
  )
}
