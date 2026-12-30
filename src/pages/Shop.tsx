import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { Link, useParams, useSearchParams } from 'react-router'
import { filtersToParams, parseFilters, SORTS, type Filters, type ProductList, type Sort } from '../../shared/shop.ts'
import { ColorDot } from '../components/ColorDot.tsx'
import { Pager } from '../components/Pager.tsx'
import { ProductGrid } from '../components/shop.tsx'
import { formatINR } from '../lib/format.ts'
import { useApi } from '../lib/useApi.ts'
import { STORE_CATEGORIES as CATEGORIES } from '../../shared/market.ts'
import { useTitle } from '../lib/title.ts'


const PRICE_BANDS: { label: string; min?: number; max?: number }[] = [
  { label: 'Under ₹500', max: 499 },
  { label: '₹500 – ₹1,000', min: 500, max: 1000 },
  { label: '₹1,000 – ₹2,500', min: 1000, max: 2500 },
  { label: 'Over ₹2,500', min: 2500 },
]

export function Shop() {
  const { category } = useParams()
  const [params, setParams] = useSearchParams()
  const filters = parseFilters(params)
  if (category) filters.category = category
  const query = filtersToParams(filters).toString()
  const { data, loading, error } = useApi<ProductList>(`catalog/products?${query}`)
  const [drawer, setDrawer] = useState(false)
  const catName = CATEGORIES.find((c) => c.id === filters.category)?.name
  useTitle(catName ?? 'Shop')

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
    ...(filters.seller ? [{ label: data?.facets.sellers.find((s) => s.id === filters.seller)?.name ?? 'Seller', clear: () => update({ seller: undefined }) }] : []),
    ...(filters.inStock ? [{ label: 'In stock', clear: () => update({ inStock: false }) }] : []),
  ]

  const sidebar = <FilterPanel filters={filters} facets={data?.facets} update={update} />

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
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
          {/* what someone typed stays in the plain bold face; our own titles are heavy */}
          <h1 className={filters.q ? 'text-3xl font-bold break-words sm:text-4xl' : 'heavy text-3xl uppercase sm:text-4xl'}>{filters.q ? `“${filters.q}”` : (catName ?? 'All products')}</h1>
          <p className="mt-2 text-sm text-neutral-500" aria-live="polite">
            {data ? `${data.total} ${data.total === 1 ? 'product' : 'products'}` : ' '}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <button onClick={() => setDrawer(true)} className="rounded-full bg-mist px-5 py-2.5 text-sm font-medium lg:hidden">
            Filters{active.length ? ` (${active.length})` : ''}
          </button>
          <label className="flex items-center gap-2 text-sm">
            <span className="hidden text-neutral-500 sm:inline">Sort by</span>
            <select aria-label="Sort products" value={filters.sort} onChange={(e) => update({ sort: e.target.value as Sort })} className="rounded-full border-r-12 border-transparent bg-mist py-2.5 pl-4 text-sm font-medium">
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

      <div className="mt-8 grid grid-cols-1 gap-5 lg:grid-cols-[290px_1fr]">
        <aside className="hidden self-start rounded-[20px] border border-neutral-200 px-6 py-5 lg:block" aria-label="Filters">
          <div className="flex items-center justify-between border-b border-neutral-200 pb-5">
            <h2 className="text-xl font-bold">Filters</h2>
            <FilterIcon />
          </div>
          {sidebar}
        </aside>
        <div>
          {error && <p className="rounded-lg bg-red-50 p-4 text-red-700">{error.message}</p>}
          {data && data.total === 0 ? (
            <div className="rounded-[20px] bg-mist px-6 py-16 text-center">
              <p className="text-2xl font-bold">Nothing matches that yet</p>
              <p className="mt-2 text-neutral-600">Try removing a filter or searching for something broader.</p>
            </div>
          ) : (
            <div className={loading && data ? 'opacity-60 transition-opacity' : ''}>
              <ProductGrid products={data?.items} loading={loading} columns="lg:grid-cols-3" count={9} />
            </div>
          )}
          {data && <Pager page={filters.page} pages={data.pages} onPage={(page) => update({ page })} />}
        </div>
      </div>

      {drawer && (
        <FilterSheet onClose={() => setDrawer(false)} total={data?.total}>
          {sidebar}
        </FilterSheet>
      )}
    </div>
  )
}


function priceLabel(f: Filters) {
  if (f.min !== undefined && f.max !== undefined) return `${formatINR(f.min)} – ${formatINR(f.max)}`
  if (f.min !== undefined) return `Over ${formatINR(f.min)}`
  return `Under ${formatINR((f.max ?? 0) + 1)}`
}

function FilterIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="text-neutral-500" aria-hidden>
      <path d="M4 7h9M17 7h3M4 17h3M11 17h9" />
      <circle cx="15" cy="7" r="2" />
      <circle cx="9" cy="17" r="2" />
    </svg>
  )
}

/** On phones and tablets the filters come up from the bottom of the screen. */
function FilterSheet({ onClose, total, children }: { onClose: () => void; total?: number; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = ref.current
    // a real modal: the browser keeps the focus inside and closes it on Escape
    el?.showModal()
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = ''
      el?.close()
    }
  }, [])
  return (
    <dialog
      ref={ref}
      aria-label="Filters"
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onClick={(e) => e.target === e.currentTarget && onClose()}
      className="m-0 mt-auto h-[88dvh] max-h-none w-full max-w-none rounded-t-[20px] bg-paper text-ink backdrop:bg-ink/50 lg:hidden"
    >
      <div className="flex h-full flex-col">
        <div className="flex items-center justify-between border-b border-neutral-200 px-5 py-4">
          <h2 className="text-xl font-bold">Filters</h2>
          <button onClick={onClose} className="rounded-full p-2 hover:bg-mist" aria-label="Close filters">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-5">{children}</div>
        <div className="border-t border-neutral-200 p-4">
          <button onClick={onClose} className="w-full rounded-full bg-ink py-3.5 font-medium text-paper">
            Show {total ?? ''} {total === 1 ? 'product' : 'products'}
          </button>
        </div>
      </div>
    </dialog>
  )
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <details open className="group min-w-0 border-b border-neutral-200 py-5 last:border-0">
      <summary className="flex cursor-pointer list-none items-center justify-between text-lg font-bold [&::-webkit-details-marker]:hidden">
        {title}
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="transition group-open:rotate-180" aria-hidden>
          <path d="M5 9l7 7 7-7" />
        </svg>
      </summary>
      <div role="group" aria-label={title} className="mt-4">
        {children}
      </div>
    </details>
  )
}

function FilterPanel({ filters, facets, update }: { filters: Filters; facets?: ProductList['facets']; update: (p: Partial<Filters>) => void }) {
  // the panel is on the page twice while the sheet is open: each copy needs its own radio group
  const id = useId()
  const toggle = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v])
  return (
    <div className="text-[15px]">
      <Group title="Category">
        <ul className="space-y-2.5">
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
        <div className="space-y-2.5">
          {PRICE_BANDS.map((b) => {
            const on = filters.min === b.min && filters.max === b.max
            return (
              <label key={b.label} className="flex cursor-pointer items-center gap-2">
                <input type="radio" name={`${id}-price`} checked={on} onChange={() => update({ min: b.min, max: b.max })} className="accent-ink" />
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
          <div className="flex flex-wrap gap-3">
            {facets.colors.map((c) => (
              <ColorDot key={c} color={c} on={filters.colors.includes(c)} onClick={() => update({ colors: toggle(filters.colors, c) })} />
            ))}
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
                  className={`min-w-11 rounded-full px-4 py-2 text-sm ${on ? 'bg-ink text-paper' : 'bg-mist text-neutral-600 hover:bg-neutral-200'}`}
                >
                  {s}
                </button>
              )
            })}
          </div>
        </Group>
      )}

      <Group title="Customer rating">
        <div className="space-y-2.5">
          {[4, 3].map((r) => (
            <label key={r} className="flex cursor-pointer items-center gap-2">
              <input type="radio" name={`${id}-rating`} checked={filters.rating === r} onChange={() => update({ rating: r })} className="accent-ink" />
              {r}★ & up
            </label>
          ))}
        </div>
      </Group>

      {!!facets?.sellers.length && (
        <Group title="Shop">
          <select aria-label="Filter by shop" value={filters.seller ?? ''} onChange={(e) => update({ seller: e.target.value || undefined })} className="w-full rounded-full border-r-12 border-transparent bg-mist py-2.5 pl-4">
            <option value="">All shops</option>
            {facets.sellers.map((s) => (
              <option key={s.id} value={s.id}>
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
      <input aria-label="Minimum price" inputMode="numeric" placeholder={`₹${facets?.price.min ?? 0}`} value={min} onChange={(e) => setMin(e.target.value.replace(/\D/g, ''))} className="w-full min-w-0 rounded-full border border-neutral-300 px-3.5 py-2 text-sm" />
      <span aria-hidden>–</span>
      <input aria-label="Maximum price" inputMode="numeric" placeholder={`₹${facets?.price.max ?? ''}`} value={max} onChange={(e) => setMax(e.target.value.replace(/\D/g, ''))} className="w-full min-w-0 rounded-full border border-neutral-300 px-3.5 py-2 text-sm" />
      <button className="rounded-full bg-ink px-4 py-2 text-sm text-paper">Go</button>
    </form>
  )
}
