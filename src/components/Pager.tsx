import { pageNumbers } from '../lib/pages.ts'

const ARROW = 'flex items-center gap-2 rounded-full border border-neutral-300 px-4 py-2 text-sm font-medium hover:border-ink disabled:opacity-40 disabled:hover:border-neutral-300'

export function Pager({ page, pages, onPage }: { page: number; pages: number; onPage: (n: number) => void }) {
  if (pages <= 1) return null
  return (
    <nav className="mt-10 flex items-center justify-between gap-2 border-t border-neutral-200 pt-5" aria-label="Pages">
      <button className={ARROW} disabled={page <= 1} onClick={() => onPage(page - 1)} aria-label="Previous page">
        <span aria-hidden>←</span>
        <span className="hidden sm:inline">Previous</span>
      </button>
      <ul className="flex items-center gap-0.5 text-sm">
        {pageNumbers(page, pages).map((n, i) => (
          <li key={n || `gap-${i}`}>
            {n ? (
              <button onClick={() => onPage(n)} aria-label={`Page ${n}`} aria-current={n === page ? 'page' : undefined} className={`h-10 min-w-9 rounded-full px-2 font-medium sm:min-w-10 ${n === page ? 'bg-mist text-ink' : 'text-neutral-600 hover:text-ink'}`}>
                {n}
              </button>
            ) : (
              <span className="px-1 text-neutral-600">…</span>
            )}
          </li>
        ))}
      </ul>
      <button className={ARROW} disabled={page >= pages} onClick={() => onPage(page + 1)} aria-label="Next page">
        <span className="hidden sm:inline">Next</span>
        <span aria-hidden>→</span>
      </button>
    </nav>
  )
}
