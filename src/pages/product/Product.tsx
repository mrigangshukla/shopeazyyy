import { useRef, useState, type ReactNode } from 'react'
import { WishButton } from '../../components/WishButton.tsx'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { sized } from '../../../shared/images.ts'
import { FREE_DELIVERY_THRESHOLD } from '../../../shared/orders.ts'
import { discountPercent, MAX_QTY, type ProductDetail, type Review } from '../../../shared/shop.ts'
import { useCart } from '../../cart/context.ts'
import { AskSylvie } from '../../chat/AskSylvie.tsx'
import { ColorDot } from '../../components/ColorDot.tsx'
import { PinCheck } from '../../components/PinCheck.tsx'
import { ReportButton } from '../../components/ReportButton.tsx'
import { Price, ProductGrid, Stars, VerifiedTick } from '../../components/shop.tsx'
import { Tabs } from '../../components/Tabs.tsx'
import { WriteReview } from './WriteReview.tsx'
import { api } from '../../lib/api.ts'
import { formatINR } from '../../lib/format.ts'
import { compareList, useCompareList } from '../../lib/compareList.ts'
import { useApi } from '../../lib/useApi.ts'
import { useTitle } from '../../lib/title.ts'
import { NotFound } from '../NotFound.tsx'
import { dimensions, findVariant, initialSelection, isAvailable, type Dim, type Selection } from './variants.ts'

type TabId = 'details' | 'reviews' | 'delivery'

const DIM_LABEL: Record<Dim, string> = { color: 'Colour', size: 'Size', option: 'Option' }

export function Product() {
  const { slug } = useParams()
  const { data: p, error, loading } = useApi<ProductDetail>(`catalog/products/${slug}`)
  if (error?.status === 404) return <NotFound />
  if (loading && !p) return <ProductSkeleton />
  if (error || !p) return <p className="mx-auto max-w-7xl px-4 py-16 text-red-700">{error?.message ?? 'Could not load this product.'}</p>
  return <ProductView key={p.id} p={p} />
}

function ProductView({ p }: { p: ProductDetail }) {
  const { add } = useCart()
  const navigate = useNavigate()
  const [sel, setSel] = useState<Selection>(() => initialSelection(p.variants))
  const [wantQty, setQty] = useState(1)
  const [image, setImage] = useState(p.image)
  const [busy, setBusy] = useState<'add' | 'buy' | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const dims = dimensions(p.variants)
  const variant = findVariant(p.variants, sel)
  const missing = dims.find((d) => !sel[d.dim])
  const price = variant?.price ?? p.price
  const mrp = p.mrp + (price - p.price)
  const gallery = [p.image, ...p.images]
  // never more than what's in stock for the chosen variant
  const qty = Math.max(1, Math.min(wantQty, variant?.stock || 1))
  const [params] = useSearchParams()
  const [tab, setTab] = useState<TabId>(() => (window.location.hash === '#reviews' ? 'reviews' : 'details'))
  const tabsRef = useRef<HTMLDivElement>(null)
  const justListed = params.get('listed') === '1'

  useTitle(p.name)

  const showReviews = () => {
    setTab('reviews')
    tabsRef.current?.scrollIntoView({ block: 'start' })
    document.getElementById('tab-reviews')?.focus({ preventScroll: true })
  }

  const go = async (mode: 'add' | 'buy') => {
    if (!variant) return setMsg(`Choose a ${DIM_LABEL[missing?.dim ?? 'size'].toLowerCase()} first.`)
    setBusy(mode)
    setMsg(null)
    try {
      await add(variant.id, qty)
      if (mode === 'buy') navigate('/checkout')
    } catch (err) {
      setMsg((err as Error).message)
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
      <nav aria-label="Breadcrumb" className="text-sm text-neutral-500">
        <Link to="/" className="hover:text-ink">
          Home
        </Link>{' '}
        /{' '}
        <Link to={`/shop/${p.categoryId}`} className="hover:text-ink">
          {p.categoryName}
        </Link>{' '}
        / <span className="text-neutral-700">{p.type}</span>
      </nav>

      {justListed && (
        <p role="status" className="mt-4 rounded-xl bg-green-50 px-4 py-3 text-sm text-green-800">
          Your listing is live. <Link to="/sell" className="underline">Back to your dashboard</Link>
        </p>
      )}

      <div className="mt-6 grid grid-cols-1 gap-10 lg:grid-cols-2">
        <div className={gallery.length > 1 ? 'min-w-0 lg:grid lg:grid-cols-[110px_1fr] lg:items-start lg:gap-3.5' : ''}>
          <div className="lg:order-2">
            <div className="aspect-square overflow-hidden rounded-[20px] bg-mist">
              <img src={sized(image, 1000)} alt={p.name} className="h-full w-full object-cover" />
            </div>
            {/* photos in visitors' shops were uploaded by people, so anyone can report them */}
            {!p.seller.isSeed && <ReportButton key={image} url={image} className="mt-2" />}
          </div>
          {/* only sellers' listings can have several photos; the store's own products have one */}
          {gallery.length > 1 && (
            <div className="mt-3 flex gap-3 overflow-x-auto p-0.5 lg:mt-0 lg:flex-col lg:overflow-visible lg:p-0">
              {gallery.map((g, i) => (
                <button key={g} onClick={() => setImage(g)} aria-pressed={g === image} className={`aspect-square w-24 shrink-0 overflow-hidden rounded-[20px] border-2 lg:w-full ${g === image ? 'border-ink' : 'border-transparent'}`} aria-label={`Show photo ${i + 1} of ${gallery.length}`}>
                  <img src={sized(g, 240)} alt="" className="h-full w-full object-cover" />
                </button>
              ))}
            </div>
          )}
        </div>

        <div>
          <h1 className="text-3xl leading-tight font-bold break-words lg:text-[2.5rem]">{p.name}</h1>
          <p className="mt-2 text-sm text-neutral-600">
            {p.brand} · sold by{' '}
            <Link to={`/shops/${p.seller.slug}`} className="font-medium text-ink underline underline-offset-4">
              {p.seller.name}
            </Link>
            , {p.seller.city}
          </p>
          {p.reviewCount > 0 && (
            <button onClick={showReviews} className="mt-3 inline-flex items-center gap-2 text-sm text-neutral-600 hover:text-ink hover:underline">
              <Stars rating={p.rating} size={20} /> {p.rating.toFixed(1)} · {p.reviewCount} reviews
            </button>
          )}
          <div className="mt-4">
            <Price price={price} mrp={mrp} size="lg" />
            {discountPercent(price, mrp) > 0 && <p className="mt-1 text-sm text-neutral-500">Inclusive of all taxes. You save {formatINR(mrp - price)}.</p>}
          </div>
          <p className="mt-4 leading-relaxed text-neutral-600">{p.description}</p>

          <div className="mt-6 space-y-6 border-t border-neutral-200 pt-6 empty:hidden">
            {dims.map(({ dim, values }) => (
              <fieldset key={dim} className="min-w-0">
                <legend className="mb-3 text-[15px]">
                  <span className="font-medium">{dim === 'option' ? (p.optionLabel ?? 'Option') : DIM_LABEL[dim]}</span>
                  {sel[dim] && <span className="text-neutral-600">: {sel[dim]}</span>}
                </legend>
                <div className="flex flex-wrap gap-3">
                  {values.map((value) => {
                    const on = sel[dim] === value
                    const ok = isAvailable(p.variants, sel, dim, value)
                    const delta = dim !== 'color' && dims.length === 1 ? (p.variants.find((v) => v[dim] === value)?.price ?? p.price) - p.price : 0
                    const pick = () => {
                      setMsg(null)
                      // picking a value that's sold out with the current choice clears the clashing choice
                      setSel((s) => (ok ? { ...s, [dim]: value } : { [dim]: value }))
                    }
                    if (dim === 'color') return <ColorDot key={value} color={value} on={on} soldOut={!ok} onClick={pick} />
                    return (
                      <button
                        key={value}
                        type="button"
                        aria-pressed={on}
                        onClick={pick}
                        className={`min-w-14 rounded-full px-5 py-2.5 text-[15px] transition ${on ? 'bg-ink text-paper' : 'bg-mist text-neutral-600 hover:bg-neutral-200'} ${ok ? '' : 'line-through'}`}
                      >
                        {value}
                        {delta > 0 && <span className="ml-1 text-xs opacity-70">+{formatINR(delta)}</span>}
                        {!ok && <span className="sr-only"> (sold out)</span>}
                      </button>
                    )
                  })}
                </div>
                {dim === 'size' && <SizeAdvice fit={p.fit} advice={p.sizeAdvice} />}
              </fieldset>
            ))}
          </div>

          <p className="mt-6 text-sm" aria-live="polite">
            {variant ? (
              variant.stock === 0 ? (
                <span className="font-medium text-red-600">Sold out in this {dims.length > 1 ? 'combination' : 'option'}</span>
              ) : variant.stock <= 3 ? (
                <span className="font-medium text-saffron-ink">Only {variant.stock} left. Order soon.</span>
              ) : (
                <span className="text-green-700">In stock</span>
              )
            ) : (
              <span className="text-neutral-500">Choose a {DIM_LABEL[missing?.dim ?? 'size'].toLowerCase()} to see stock</span>
            )}
          </p>

          <div className="mt-4 flex flex-wrap items-center gap-3">
            <div role="group" className="flex items-center rounded-full bg-mist px-2" aria-label="Quantity">
              <button className="px-3 py-3 disabled:opacity-40" onClick={() => setQty(qty - 1)} disabled={qty <= 1} aria-label="One fewer">
                −
              </button>
              <span className="w-8 text-center" aria-live="polite">
                {qty}
              </span>
              <button className="px-3 py-3 disabled:opacity-40" onClick={() => setQty(qty + 1)} disabled={qty >= Math.min(MAX_QTY, variant?.stock ?? MAX_QTY)} aria-label="One more">
                +
              </button>
            </div>
            <button onClick={() => go('add')} disabled={busy !== null || variant?.stock === 0} className="flex-1 rounded-full bg-ink px-6 py-3.5 font-medium whitespace-nowrap text-paper hover:bg-charcoal disabled:opacity-50">
              {busy === 'add' ? 'Adding…' : 'Add to cart'}
            </button>
            <button onClick={() => go('buy')} disabled={busy !== null || variant?.stock === 0} className="flex-1 rounded-full border border-ink px-6 py-3.5 font-medium whitespace-nowrap hover:bg-mist disabled:opacity-50">
              {busy === 'buy' ? 'One moment…' : 'Buy now'}
            </button>
          </div>
          {msg && (
            <p role="alert" className="mt-3 text-sm text-red-600">
              {msg}
            </p>
          )}

          <p className="mt-5 text-sm text-neutral-600">
            {price * qty > FREE_DELIVERY_THRESHOLD ? 'Free delivery on this order.' : `Delivery ₹49, or free on orders over ₹${FREE_DELIVERY_THRESHOLD}.`} {p.returnable ? '7-day returns.' : 'No returns on this item.'}
          </p>

          <div className="flex flex-wrap items-center gap-x-4">
            <AskSylvie text={`About the ${p.name}: `} label="Ask Sylvie about this" />
            <CompareButton id={p.id} />
            <WishButton productId={p.id} name={p.name} withLabel className="mt-4 rounded-full border border-neutral-300 px-4 py-2 text-sm hover:border-ink" />
          </div>
        </div>
      </div>

      <div ref={tabsRef} className="mt-14 scroll-mt-24">
        <Tabs<TabId>
          label="About this product"
          value={tab}
          onChange={setTab}
          tabs={[
            { id: 'details', label: 'Details', content: <Details p={p} dims={dims} /> },
            { id: 'reviews', label: 'Reviews', content: <Reviews p={p} /> },
            { id: 'delivery', label: <>Delivery <span className="hidden sm:inline">&amp; returns</span></>, content: <Delivery p={p} total={price * qty} /> },
          ]}
        />
      </div>

      {p.similar.length > 0 && (
        <section className="mt-16" aria-labelledby="similar-h">
          <h2 id="similar-h" className="heavy text-center text-3xl uppercase sm:text-5xl">
            You might also like
          </h2>
          <div className="mt-8 lg:mt-12">
            <ProductGrid products={p.similar} />
          </div>
        </section>
      )}
    </div>
  )
}

function Row({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[6.5rem_1fr] gap-4 border-b border-neutral-200 py-4 last:border-0 sm:grid-cols-[14rem_1fr]">
      <dt className="text-neutral-600">{name}</dt>
      <dd className="min-w-0 font-medium break-words">{children}</dd>
    </div>
  )
}

function Details({ p, dims }: { p: ProductDetail; dims: ReturnType<typeof dimensions> }) {
  return (
    <dl className="mx-auto max-w-4xl">
      <Row name="Type">{p.type}</Row>
      <Row name="Brand">{p.brand}</Row>
      {dims.map(({ dim, values }) => (
        <Row key={dim} name={dim === 'option' ? (p.optionLabel ?? 'Options') : dim === 'color' ? 'Colours' : 'Sizes'}>
          {values.join(', ')}
        </Row>
      ))}
      <Row name="Category">
        <Link to={`/shop/${p.categoryId}`} className="underline underline-offset-4">
          {p.categoryName}
        </Link>
      </Row>
      <Row name="Sold by">
        <Link to={`/shops/${p.seller.slug}`} className="underline underline-offset-4">
          {p.seller.name}
        </Link>
        , {p.seller.city}
      </Row>
    </dl>
  )
}

function Delivery({ p, total }: { p: ProductDetail; total: number }) {
  return (
    <dl className="mx-auto max-w-4xl">
      <Row name="Delivery">
        {total > FREE_DELIVERY_THRESHOLD ? 'Free delivery on this order.' : `₹49, or free on orders over ₹${FREE_DELIVERY_THRESHOLD}.`}
        <div className="font-normal">
          <PinCheck />
        </div>
      </Row>
      <Row name="Returns">
        {p.returnable ? '7-day returns and exchanges.' : `${p.categoryName} can't be returned once delivered, for hygiene and copyright reasons.`}{' '}
        <Link to="/help/returns" className="underline underline-offset-4">
          How returns work
        </Link>
      </Row>
      <Row name="Payment">UPI, cards or cash on delivery.</Row>
    </dl>
  )
}

function SizeAdvice({ fit, advice }: { fit: ProductDetail['fit']; advice: ProductDetail['sizeAdvice'] }) {
  if (advice)
    return (
      <p className="mt-2 text-sm text-neutral-600">
        <span className="font-medium text-ink">Your size: {advice.size}.</span> {advice.reason}
      </p>
    )
  const total = fit.runs_small + fit.true_to_size + fit.runs_large
  if (total < 3) return null
  const top = (Object.entries(fit) as [keyof typeof fit, number][]).sort((a, b) => b[1] - a[1])[0]
  const share = Math.round((top[1] / total) * 100)
  const text = { runs_small: 'say it runs small: consider one size up', true_to_size: 'say it fits true to size', runs_large: 'say it runs large: consider one size down' }[top[0]]
  return (
    <p className="mt-2 text-sm text-neutral-600">
      <span className="font-medium text-ink">Fit tip:</span> {share}% of {total} reviewers {text}.
    </p>
  )
}

function CompareButton({ id }: { id: string }) {
  const ids = useCompareList()
  const on = ids.includes(id)
  return (
    <button onClick={() => compareList.toggle(id)} aria-pressed={on} className={`mt-4 rounded-full border px-4 py-2 text-sm ${on ? 'border-ink bg-ink text-paper' : 'border-neutral-300 hover:border-ink'}`}>
      {on ? '✓ Added to compare' : 'Compare'}
    </button>
  )
}

function CustomersSay({ s }: { s: NonNullable<ProductDetail['reviewSummary']> }) {
  return (
    <div className="rounded-[20px] bg-mist p-6">
      <h2 className="text-xl font-bold">Customers say</h2>
      <p className="mt-1 leading-relaxed text-neutral-700">{s.line}</p>
      <ul className="mt-3 flex flex-wrap gap-2 text-sm" aria-label="What customers like and dislike">
        {s.pros.map((x) => (
          <li key={x} className="rounded-full bg-paper px-3 py-1 text-green-800">
            <span aria-hidden>+ </span>
            <span className="sr-only">Liked: </span>
            {x}
          </li>
        ))}
        {s.cons.map((x) => (
          <li key={x} className="rounded-full bg-paper px-3 py-1 text-red-700">
            <span aria-hidden>− </span>
            <span className="sr-only">Disliked: </span>
            {x}
          </li>
        ))}
      </ul>
      <p className="mt-3 text-xs text-neutral-600">Summarised by Sylvie from {s.count} reviews. It can get things wrong: the reviews below are the real thing.</p>
    </div>
  )
}

function Reviews({ p }: { p: ProductDetail }) {
  const [reviews, setReviews] = useState<Review[]>(p.reviews)
  const [sort, setSort] = useState<'new' | 'high' | 'low'>('new')
  const [more, setMore] = useState(p.reviewCount > p.reviews.length)
  const [busy, setBusy] = useState(false)
  const [added, setAdded] = useState(0)
  const total = Object.values(p.ratingBreakdown).reduce((a, b) => a + b, 0) + added

  const load = async (s: typeof sort, offset: number) => {
    setBusy(true)
    try {
      const r = await api<{ reviews: Review[] }>(`catalog/products/${p.slug}/reviews?offset=${offset}&sort=${s}`)
      setReviews((prev) => (offset === 0 ? r.reviews : [...prev, ...r.reviews]))
      setMore(offset + r.reviews.length < p.reviewCount)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section aria-label="Reviews">
      {p.reviewCount > 0 && (
        <div className={`mb-10 grid gap-5 ${p.reviewSummary ? 'lg:grid-cols-[380px_1fr]' : 'max-w-md'}`}>
          {/* the summary comes from the server; a review just posted shows up in it on the next visit */}
          <div className="rounded-[20px] border border-neutral-200 p-6">
            <div className="flex items-center gap-4">
              <p className="text-5xl font-bold">{p.rating.toFixed(1)}</p>
              <div>
                <Stars rating={p.rating} size={20} />
                <p className="text-sm text-neutral-600">{total} reviews</p>
              </div>
            </div>
            <ul className="mt-5 space-y-2">
              {([5, 4, 3, 2, 1] as const).map((r) => (
                <li key={r} className="flex items-center gap-3 text-sm">
                  <span className="w-6">{r}★</span>
                  <span className="h-2 flex-1 overflow-hidden rounded-full bg-mist">
                    <span className="block h-full rounded-full bg-saffron" style={{ width: `${(p.ratingBreakdown[r] / total) * 100}%` }} />
                  </span>
                  <span className="w-8 text-right text-neutral-600">{p.ratingBreakdown[r]}</span>
                </li>
              ))}
            </ul>
          </div>
          {p.reviewSummary && <CustomersSay s={p.reviewSummary} />}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-2xl font-bold">
          All reviews <span className="text-base font-normal text-neutral-600">({total})</span>
        </h2>
        {reviews.length > 0 && (
          <select
            aria-label="Sort reviews"
            value={sort}
            onChange={(e) => {
              const s = e.target.value as typeof sort
              setSort(s)
              load(s, 0)
            }}
            className="rounded-full border-r-12 border-transparent bg-mist py-2.5 pl-4 text-sm font-medium"
          >
            <option value="new">Newest</option>
            <option value="high">Highest rated</option>
            <option value="low">Lowest rated</option>
          </select>
        )}
      </div>
      <WriteReview
        p={p}
        onPosted={(r) => {
          setReviews((prev) => [r, ...prev])
          setAdded((n) => n + 1)
        }}
      />
      {reviews.length === 0 ? (
        <p className="mt-4 text-neutral-600">No reviews yet. Buy it and be the first to review it.</p>
      ) : (
        <>
          <ul className="mt-6 grid gap-5 md:grid-cols-2">
            {reviews.map((r) => (
              <li key={r.id} className="flex min-w-0 flex-col rounded-[20px] border border-neutral-200 p-6">
                <Stars rating={r.rating} size={20} />
                <p className="mt-3 flex items-center gap-1.5 text-lg font-bold">
                  {r.author} {r.verified && <VerifiedTick />}
                </p>
                <p className="mt-2 font-medium break-words">{r.title}</p>
                <p className="mt-1 flex-1 break-words text-neutral-600">{r.body}</p>
                {r.images.length > 0 && (
                  <ul className="mt-4 flex flex-wrap gap-3" aria-label="Photos from this review">
                    {r.images.map((img) => (
                      <li key={img}>
                        <a href={sized(img, 1600)} target="_blank" rel="noreferrer">
                          <img src={sized(img, 200)} alt={`Photo from ${r.author}`} className="h-24 w-24 rounded-xl bg-mist object-cover" loading="lazy" />
                        </a>
                        <ReportButton url={img} className="mt-1" />
                      </li>
                    ))}
                  </ul>
                )}
                <p className="mt-5 text-sm text-neutral-600">Posted on {new Date(r.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })}</p>
              </li>
            ))}
          </ul>
          {more && (
            <div className="mt-8 text-center">
              <button onClick={() => load(sort, reviews.length)} disabled={busy} className="rounded-full border border-neutral-300 px-10 py-3.5 font-medium hover:border-ink disabled:opacity-50">
                {busy ? 'Loading…' : 'Load more reviews'}
              </button>
            </div>
          )}
        </>
      )}
    </section>
  )
}

function ProductSkeleton() {
  return (
    <div className="mx-auto grid max-w-7xl gap-10 px-4 py-14 sm:px-6 lg:grid-cols-2" aria-busy="true">
      <div className="aspect-square animate-pulse rounded-[20px] bg-mist" />
      <div className="space-y-4">
        <div className="h-4 w-1/3 animate-pulse rounded bg-mist" />
        <div className="h-10 w-4/5 animate-pulse rounded bg-mist" />
        <div className="h-8 w-1/4 animate-pulse rounded bg-mist" />
        <div className="h-24 animate-pulse rounded bg-mist" />
      </div>
    </div>
  )
}
