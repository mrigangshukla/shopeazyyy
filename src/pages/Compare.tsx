// /compare?ids=P1,P2: products side by side. Opened from the Compare tray or from Sylvie's comparison in chat.
import { Link, useSearchParams } from 'react-router'
import { MAX_COMPARE, parseCompareIds, winners, type CompareItem } from '../../shared/compare.ts'
import { sized } from '../../shared/images.ts'
import { Price, Stars } from '../components/shop.tsx'
import { compareList, useCompareList } from '../lib/compareList.ts'
import { useTitle } from '../lib/title.ts'
import { useApi } from '../lib/useApi.ts'

type Row = { label: string; key?: 'price' | 'rating' | 'reviews'; cell: (p: CompareItem) => React.ReactNode }

const ROWS: Row[] = [
  { label: 'Price', key: 'price', cell: (p) => <Price price={p.price} mrp={p.mrp} /> },
  { label: 'Rating', key: 'rating', cell: (p) => (p.reviewCount ? <span className="flex items-center gap-1.5"><Stars rating={p.rating} size={12} /> {p.rating.toFixed(1)}</span> : 'No reviews yet') },
  { label: 'Reviews', key: 'reviews', cell: (p) => p.reviewCount },
  { label: 'Customers say', cell: (p) => p.says?.line ?? '–' },
  { label: 'Liked', cell: (p) => (p.says?.pros.length ? p.says.pros.join(', ') : '–') },
  { label: 'Disliked', cell: (p) => (p.says?.cons.length ? p.says.cons.join(', ') : '–') },
  { label: 'Fit', cell: (p) => p.fit ?? '–' },
  { label: 'Returns', cell: (p) => (p.returnable ? '7-day returns' : 'Not returnable') },
  { label: 'Stock', cell: (p) => (p.inStock ? 'In stock' : <span className="text-red-700">Sold out</span>) },
  { label: 'Sold by', cell: (p) => p.sellerName },
]

const WIN = { price: 'Lowest', rating: 'Top rated', reviews: 'Most reviewed' } as const

export function Compare() {
  useTitle('Compare')
  const [params, setParams] = useSearchParams()
  const picked = useCompareList()
  const fromLink = parseCompareIds(params.get('ids'))
  const ids = fromLink.length ? fromLink : picked
  const { data, loading, error } = useApi<{ items: CompareItem[] }>(ids.length ? `catalog/compare?ids=${ids.join(',')}` : null)
  const items = data?.items ?? []
  const w = winners(items)

  const remove = (id: string) => {
    compareList.remove(id)
    setParams({ ids: ids.filter((x) => x !== id).join(',') })
  }

  return (
    <div className="mx-auto max-w-7xl px-5 py-10 sm:px-8">
      <h1 className="font-display text-4xl font-light">Compare</h1>
      {!ids.length ? (
        <p className="mt-4 text-neutral-600">
          Nothing to compare yet. Tap <strong>Compare</strong> on up to {MAX_COMPARE} product pages, or ask Sylvie to compare a few for you. <Link to="/shop" className="underline">Browse the shop</Link>
        </p>
      ) : error ? (
        <p className="mt-4 text-red-700" role="alert">{error.message}</p>
      ) : loading && !items.length ? (
        <div className="mt-8 h-96 animate-pulse rounded-2xl bg-mist" aria-busy="true" />
      ) : (
        <div className="mt-8 overflow-x-auto">
          <table className="w-full min-w-[640px] border-collapse text-left text-sm">
            <caption className="sr-only">Products side by side</caption>
            <thead>
              <tr>
                <th scope="col" className="w-32 p-3"><span className="sr-only">Detail</span></th>
                {items.map((p) => (
                  <th key={p.id} scope="col" className="p-3 align-top font-normal">
                    <Link to={`/p/${p.slug}`} className="group block">
                      <img src={sized(p.image, 320)} alt="" className="aspect-[4/5] w-full max-w-48 rounded-xl bg-mist object-cover" />
                      <span className="mt-2 block font-medium group-hover:underline">{p.name}</span>
                    </Link>
                    <button onClick={() => remove(p.id)} className="mt-1 text-xs text-neutral-500 underline hover:text-ink">Remove</button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {ROWS.map((r) => (
                <tr key={r.label} className="border-t border-neutral-200">
                  <th scope="row" className="p-3 align-top font-medium text-neutral-600">{r.label}</th>
                  {items.map((p) => (
                    <td key={p.id} className="p-3 align-top">
                      {r.cell(p)}
                      {r.key && w[r.key] === p.id && <span className="mt-1 block text-xs font-semibold text-saffron-ink">{WIN[r.key]}</span>}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          {items.length < 2 && <p className="mt-4 text-neutral-600">Add another product to compare it with.</p>}
        </div>
      )}
    </div>
  )
}
