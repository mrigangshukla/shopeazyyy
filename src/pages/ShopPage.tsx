import { Link, useParams, useSearchParams } from 'react-router'
import { sized } from '../../shared/images.ts'
import { filtersToParams, parseFilters, type ProductList } from '../../shared/shop.ts'
import { ReportButton } from '../components/ReportButton.tsx'
import { Pager } from '../components/Pager.tsx'
import { ProductGrid, Stars } from '../components/shop.tsx'
import { useApi } from '../lib/useApi.ts'
import { NotFound } from './NotFound.tsx'
import { useTitle } from '../lib/title.ts'

interface Shop { slug: string; name: string; city: string; description: string; logo: string | null; isSeed: boolean; rating: number | null; products: number; since: string }

export function ShopPage() {
  const { slug = '' } = useParams()
  const [params, setParams] = useSearchParams()
  const page = Math.max(1, Number(params.get('page')) || 1)
  const shop = useApi<{ shop: Shop }>(`catalog/sellers/${slug}`)
  const filters = parseFilters(new URLSearchParams({ seller: slug, sort: 'new', page: String(page) }))
  const list = useApi<ProductList>(`catalog/products?${filtersToParams(filters)}`)

  useTitle(shop.data?.shop?.name)
  if (shop.error?.status === 404) return <NotFound />
  const s = shop.data?.shop
  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <nav className="text-sm text-neutral-500" aria-label="Breadcrumb">
        <Link to="/" className="hover:text-ink">
          Home
        </Link>{' '}
        / <span>Shops</span>
      </nav>
      {s ? (
        <header className="mt-6 flex flex-wrap items-start gap-6 rounded-[20px] bg-mist p-6 sm:p-8">
          <div>
            {s.logo ? (
              <img src={sized(s.logo, 200)} alt={`${s.name} logo`} className="h-24 w-24 rounded-full bg-paper object-cover" />
            ) : (
              <span className="grid h-24 w-24 place-items-center rounded-full bg-ink text-4xl font-bold text-paper" aria-hidden>
                {s.name.charAt(0)}
              </span>
            )}
            {s.logo && <ReportButton url={s.logo} className="mt-2" />}
          </div>
          <div className="min-w-0 flex-1">
            <h1 className="heavy text-3xl break-words uppercase sm:text-5xl">{s.name}</h1>
            <p className="mt-2 text-sm text-neutral-600">
              {s.city} · {s.products} product{s.products === 1 ? '' : 's'} · selling since {new Date(s.since).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })}
            </p>
            {s.rating !== null && (
              <p className="mt-2 flex items-center gap-2 text-sm">
                <Stars rating={s.rating} /> {s.rating.toFixed(1)} from shoppers
              </p>
            )}
            <p className="mt-4 max-w-2xl text-neutral-700">{s.description}</p>
            {!s.isSeed && <p className="mt-3 text-xs text-neutral-600">Opened by a visitor to this demo. Listings aren't checked before they go live; please report anything inappropriate.</p>}
          </div>
        </header>
      ) : (
        <div className="mt-6 h-40 animate-pulse rounded-[20px] bg-mist" />
      )}

      <div className="mt-10">
        {list.data && list.data.total === 0 ? (
          <p className="py-16 text-center text-neutral-600">This shop has nothing on sale right now.</p>
        ) : (
          <ProductGrid products={list.data?.items} loading={list.loading} />
        )}
      </div>
      {list.data && <Pager page={page} pages={list.data.pages} onPage={(n) => setParams(n === 1 ? {} : { page: String(n) })} />}
    </div>
  )
}
