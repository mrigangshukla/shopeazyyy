import { useEffect, useState, type ReactNode } from 'react'
import { Link, useParams, useSearchParams } from 'react-router'
import { filtersToParams, parseFilters, SORTS, type Filters, type ProductList, type Sort } from '../../shared/shop.ts'
import { ProductGrid } from '../components/shop.tsx'
import { formatINR } from '../lib/format.ts'
import { useApi } from '../lib/useApi.ts'

const CATEGORIES = [
  { id: 'womens', name: "Women's" },
  { id: 'mens', name: "Men's" },
  { id: 'footwear', name: 'Footwear' },
  { id: 'electronics', name: 'Electronics' },
  { id: 'home', name: 'Home & Kitchen' },
  { id: 'beauty', name: 'Beauty' },
  { id: 'sports', name: 'Sports' },
  { id: 'books', name: 'Books' },
]

const PRICE_BANDS: { label: string; min?: number; max?: number }[] = [
  { label: 'Under ₹500', max: 499 },
  { label: '₹500 – ₹1,000', min: 500, max: 1000 },
  { label: '₹1,000 – ₹2,500', min: 1000, max: 2500 },
  { label: 'Over ₹2,500', min: 2500 },
]

const SWATCH: Record<string, string> = {
  Black: '#111', White: '#fff', Navy: '#1f2a44', Olive: '#6b7040', Grey: '#9ca3af', Maroon: '#6d1a28', 'Sky Blue': '#8ec5ff', Beige: '#e8dcc4',
  Mustard: '#d6a21e', Pink: '#f4a7bb', Teal: '#14808a', Lavender: '#c4b5fd', Peach: '#f9c4a0', Tan: '#c79a6b', Brown: '#6b4226', Red: '#d62828',
  Blue: '#2563eb', Green: '#15803d', Terracotta: '#c2593a', Sage: '#9caf88', Purple: '#7e22ce', Orange: '#f97316',
}

export function Shop() {
  const { category } = useParams()
  const [params, setParams] = useSearchParams()
  const filters = parseFilters(params)
  if (category) filters.category = category
  const query = filtersToParams(filters).toString()
  const { data, loading, error } = useApi<ProductList>(`catalog/products?${query}`)
  const [drawer, setDrawer] = useState(false)
  const catName = CATEGORIES.find((c) => c.id === filters.category)?.name

  // Update the URL (the source of truth); category lives in the path, the rest in the query.
  const update = (patch: Partial<Filters>) => {
    const next = { ...filters, page: 1, ...patch }
    const p = filtersToParams({ ...next, category: undefined })
    setParams(p)
  }
  useEffect(() => {
    window.scrollTo({ top: 0 })
  }, [filters.page, filters.category])

  const active = [
    ...filters.colors.map((c) => ({ label: c, clear: () => update({ colors: filters.colors.filter((x) => x !== c) }) })),
    ...filters.sizes.map((s) => ({ label: `Size ${s}`, clear: () => update({ sizes: filters.sizes.filter((x) => x !== s) }) })),
    ...(filters.min !== undefined || filters.max !== undefined ? [{ label: priceLabel(filters), clear: () => update({ min: undefined, max: undefined }) }] : []),
    ...(filters.rating ? [{ label: `${filters.rating}★ & up`, clear: () => update({ rating: undefined }) }] : []),
    ...(filters.seller ? [{ label: data?.facets.sellers.find((s) => slugOf(s.name) === filters.seller)?.name ?? 'Seller', clear: () => update({ seller: undefined }) }] : []),
    ...(filters.inStock ? [{ label: 'In stock', clear: () => update({ inStock: false }) }] : []),
  ]

  const sidebar = <FilterPanel filters={filters} facets={data?.facets} update={update} />

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <nav aria-label="Breadcrumb" className="text-sm text-neutral-500">
        <Link to="/" className="hover:text-ink">
          Home
        </Link>{' '}
        /{' '}
        <Link to="/shop" className="hover:text-ink">
          Shop
        </Link>
        {catName && <> / {catName}</>}
      </nav>
      <div className="mt-4 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-5xl font-light">{filters.q ? `“${filters.q}”` : (catName ?? 'All products')}</h1>
          <p className="mt-2 text-sm text-neutral-500" aria-live="polite">
            {data ? `${data.total} ${data.total === 1 ? 'product' : 'products'}` : ' '}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <button onClick={() => setDrawer(true)} className="rounded-full border border-neutral-300 px-4 py-2 text-sm lg:hidden">
            Filters{active.length ? ` (${active.length})` : ''}
          </button>
          <label className="flex items-center gap-2 text-sm">
            <span className="hidden text-neutral-500 sm:inline">Sort by</span>
            <select value={filters.sort} onChange={(e) => update({ sort: e.target.value as Sort })} className="rounded-full border border-neutral-300 bg-paper px-4 py-2 text-sm">
              {Object.entries(SORTS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      {!filters.category && !filters.q && (
        <div className="mt-6 flex flex-wrap gap-2">
          {CATEGORIES.map((c) => (
            <Link key={c.id} to={`/shop/${c.id}`} className="rounded-full bg-mist px-4 py-2 text-sm hover:bg-neutral-200">
              {c.name}
            </Link>
          ))}
        </div>
      )}

      {active.length > 0 && (
        <div className="mt-6 flex flex-wrap items-center gap-2">
          {active.map((a) => (
            <button key={a.label} onClick={a.clear} className="flex items-center gap-1.5 rounded-full bg-ink px-3 py-1.5 text-xs text-paper">
              {a.label} <span aria-hidden>×</span>
              <span className="sr-only">remove filter</span>
            </button>
          ))}
          <button onClick={() => setParams(filters.q ? new URLSearchParams({ q: filters.q }) : new URLSearchParams())} className="text-xs underline underline-offset-2">
            Clear all
          </button>
        </div>
      )}

      <div className="mt-8 grid gap-10 lg:grid-cols-[240px_1fr]">
        <aside className="hidden lg:block" aria-label="Filters">
          {sidebar}
        </aside>
        <div>
          {error && <p className="rounded-lg bg-red-50 p-4 text-red-700">{error.message}</p>}
          {data && data.total === 0 ? (
            <div className="rounded-2xl bg-mist px-6 py-16 text-center">
              <p className="font-display text-2xl">Nothing matches that yet</p>
              <p className="mt-2 text-neutral-600">Try removing a filter or searching for something broader.</p>
            </div>
          ) : (
            <div className={loading && data ? 'opacity-60 transition-opacity' : ''}>
              <ProductGrid products={data?.items} loading={loading} columns="lg:grid-cols-3 xl:grid-cols-4" />
            </div>
          )}
          {data && data.pages > 1 && (
            <nav className="mt-12 flex items-center justify-center gap-2" aria-label="Pages">
              <PageButton disabled={filters.page <= 1} onClick={() => update({ page: filters.page - 1 })}>
                ← Previous
              </PageButton>
              <span className="px-3 text-sm text-neutral-500">
                Page {filters.page} of {data.pages}
              </span>
              <PageButton disabled={filters.page >= data.pages} onClick={() => update({ page: filters.page + 1 })}>
                Next →
              </PageButton>
            </nav>
          )}
        </div>
      </div>

      {drawer && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Filters">
          <div className="absolute inset-0 bg-ink/40" onClick={() => setDrawer(false)} />
          <div className="absolute inset-y-0 left-0 flex w-full max-w-sm flex-col bg-paper">
            <div className="flex items-center justify-between border-b border-neutral-200 px-5 py-4">
              <h2 className="font-display text-2xl">Filters</h2>
              <button onClick={() => setDrawer(false)} className="text-sm underline">
                Done
              </button>
            </div>
            <div className="flex-1 overflow-y-auto px-5 py-4">{sidebar}</div>
            <div className="border-t border-neutral-200 p-4">
              <button onClick={() => setDrawer(false)} className="w-full rounded-lg bg-ink py-3 font-medium text-paper">
                Show {data?.total ?? ''} products
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

const slugOf = (name: string) => name.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

function priceLabel(f: Filters) {
  if (f.min !== undefined && f.max !== undefined) return `${formatINR(f.min)} – ${formatINR(f.max)}`
  if (f.min !== undefined) return `Over ${formatINR(f.min)}`
  return `Under ${formatINR((f.max ?? 0) + 1)}`
}

function PageButton({ children, ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button className="rounded-full border border-neutral-300 px-4 py-2 text-sm hover:border-ink disabled:opacity-40 disabled:hover:border-neutral-300" {...rest}>
      {children}
    </button>
  )
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="border-b border-neutral-200 py-5 first:pt-0">
      <legend className="mb-3 text-sm font-medium">{title}</legend>
      {children}
    </fieldset>
  )
}

function FilterPanel({ filters, facets, update }: { filters: Filters; facets?: ProductList['facets']; update: (p: Partial<Filters>) => void }) {
  const toggle = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v])
  return (
    <div className="text-sm">
      <Group title="Category">
        <ul className="space-y-1.5">
          <li>
            <Link to={{ pathname: '/shop', search: filters.q ? `?q=${encodeURIComponent(filters.q)}` : '' }} className={!filters.category ? 'font-medium' : 'text-neutral-600 hover:text-ink'}>
              All products
            </Link>
          </li>
          {CATEGORIES.map((c) => (
            <li key={c.id}>
              <Link to={{ pathname: `/shop/${c.id}`, search: filters.q ? `?q=${encodeURIComponent(filters.q)}` : '' }} className={filters.category === c.id ? 'font-medium' : 'text-neutral-600 hover:text-ink'}>
                {c.name}
              </Link>
            </li>
          ))}
        </ul>
      </Group>

      <Group title="Price">
        <div className="space-y-1.5">
          {PRICE_BANDS.map((b) => {
            const on = filters.min === b.min && filters.max === b.max
            return (
              <label key={b.label} className="flex cursor-pointer items-center gap-2">
                <input type="radio" name="price" checked={on} onChange={() => update({ min: b.min, max: b.max })} className="accent-ink" />
                {b.label}
              </label>
            )
          })}
        </div>
        {/* keyed so the inputs reset when the price filter changes elsewhere */}
        <PriceRange key={`${filters.min}-${filters.max}`} filters={filters} facets={facets} update={update} />
      </Group>

      {!!facets?.colors.length && (
        <Group title="Colour">
          <div className="flex flex-wrap gap-2">
            {facets.colors.map((c) => {
              const on = filters.colors.includes(c)
              return (
                <button
                  key={c}
                  type="button"
                  onClick={() => update({ colors: toggle(filters.colors, c) })}
                  aria-pressed={on}
                  title={c}
                  className={`flex items-center gap-1.5 rounded-full border py-1 pl-1 pr-2.5 text-xs ${on ? 'border-ink bg-ink text-paper' : 'border-neutral-300 hover:border-ink'}`}
                >
                  <span className="h-4 w-4 rounded-full border border-neutral-300" style={{ background: SWATCH[c] ?? '#ccc' }} aria-hidden />
                  {c}
                </button>
              )
            })}
          </div>
        </Group>
      )}

      {!!facets?.sizes.length && (
        <Group title={filters.category === 'books' ? 'Format' : filters.category === 'beauty' ? 'Size / shade' : 'Size'}>
          <div className="flex flex-wrap gap-2">
            {facets.sizes.map((s) => {
              const on = filters.sizes.includes(s)
              return (
                <button
                  key={s}
                  type="button"
                  onClick={() => update({ sizes: toggle(filters.sizes, s) })}
                  aria-pressed={on}
                  className={`min-w-10 rounded-lg border px-2.5 py-1.5 text-xs ${on ? 'border-ink bg-ink text-paper' : 'border-neutral-300 hover:border-ink'}`}
                >
                  {s}
                </button>
              )
            })}
          </div>
        </Group>
      )}

      <Group title="Customer rating">
        <div className="space-y-1.5">
          {[4, 3].map((r) => (
            <label key={r} className="flex cursor-pointer items-center gap-2">
              <input type="radio" name="rating" checked={filters.rating === r} onChange={() => update({ rating: r })} className="accent-ink" />
              {r}★ & up
            </label>
          ))}
        </div>
      </Group>

      {!!facets?.sellers.length && (
        <Group title="Shop">
          <select value={filters.seller ?? ''} onChange={(e) => update({ seller: e.target.value || undefined })} className="w-full rounded-lg border border-neutral-300 bg-paper px-2 py-1.5">
            <option value="">All shops</option>
            {facets.sellers.map((s) => (
              <option key={s.id} value={slugOf(s.name)}>
                {s.name}
              </option>
            ))}
          </select>
        </Group>
      )}

      <Group title="Availability">
        <label className="flex cursor-pointer items-center gap-2">
          <input type="checkbox" checked={filters.inStock} onChange={(e) => update({ inStock: e.target.checked })} className="accent-ink" />
          In stock only
        </label>
      </Group>
    </div>
  )
}

function PriceRange({ filters, facets, update }: { filters: Filters; facets?: ProductList['facets']; update: (p: Partial<Filters>) => void }) {
  const [min, setMin] = useState(filters.min?.toString() ?? '')
  const [max, setMax] = useState(filters.max?.toString() ?? '')
  return (
    <form
      className="mt-3 flex items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault()
        update({ min: min ? Number(min) : undefined, max: max ? Number(max) : undefined })
      }}
    >
      <input aria-label="Minimum price" inputMode="numeric" placeholder={`₹${facets?.price.min ?? 0}`} value={min} onChange={(e) => setMin(e.target.value.replace(/\D/g, ''))} className="w-full rounded-lg border border-neutral-300 px-2 py-1.5" />
      <span aria-hidden>–</span>
      <input aria-label="Maximum price" inputMode="numeric" placeholder={`₹${facets?.price.max ?? ''}`} value={max} onChange={(e) => setMax(e.target.value.replace(/\D/g, ''))} className="w-full rounded-lg border border-neutral-300 px-2 py-1.5" />
      <button className="rounded-lg bg-ink px-3 py-1.5 text-paper">Go</button>
    </form>
  )
}
