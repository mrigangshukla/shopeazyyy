import { Link, useLocation } from 'react-router'
import { compareList, useCompareList } from '../lib/compareList.ts'

/** Bottom-left pill while products are picked for comparison (the Sylvie button is bottom-right). */
export function CompareTray() {
  const ids = useCompareList()
  const { pathname } = useLocation()
  if (!ids.length || pathname === '/compare') return null
  return (
    <div className="fixed bottom-5 left-5 z-30 flex items-center gap-1 rounded-full bg-ink py-1.5 pr-1.5 pl-4 text-sm text-paper shadow-lg print:hidden">
      <Link to={`/compare?ids=${ids.join(',')}`} className="font-medium hover:underline">
        Compare {ids.length} {ids.length === 1 ? 'product' : 'products'}
      </Link>
      <button onClick={compareList.clear} className="rounded-full px-2 py-1 text-neutral-300 hover:text-paper" aria-label="Clear the comparison">
        ✕
      </button>
    </div>
  )
}
