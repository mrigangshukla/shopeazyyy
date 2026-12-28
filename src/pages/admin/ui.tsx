// Small pieces shared by the /admin pages.
import type { ReactNode } from 'react'

export function Chip({ children, tone = 'grey' }: { children: ReactNode; tone?: 'grey' | 'green' | 'amber' | 'red' | 'dark' }) {
  const tones = { grey: 'bg-neutral-100 text-neutral-700', green: 'bg-emerald-50 text-emerald-800', amber: 'bg-amber-50 text-amber-900', red: 'bg-red-50 text-red-800', dark: 'bg-ink text-white' }
  return <span className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${tones[tone]}`}>{children}</span>
}

export function Card({ title, children, action }: { title?: string; children: ReactNode; action?: ReactNode }) {
  return (
    <section className="rounded-[20px] border border-neutral-200 bg-white p-4 sm:p-5">
      {(title || action) && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          {title && <h2 className="text-lg font-bold">{title}</h2>}
          {action}
        </div>
      )}
      {children}
    </section>
  )
}
