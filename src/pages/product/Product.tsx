import { useState } from 'react'
import { WishButton } from '../../components/WishButton.tsx'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { sized } from '../../../shared/images.ts'
import { FREE_DELIVERY_THRESHOLD } from '../../../shared/orders.ts'
import { discountPercent, MAX_QTY, type ProductDetail, type Review } from '../../../shared/shop.ts'
import { useCart } from '../../cart/context.ts'
import { AskSylvie } from '../../chat/AskSylvie.tsx'
import { PinCheck } from '../../components/PinCheck.tsx'
import { ReportButton } from '../../components/ReportButton.tsx'
import { Price, Stars } from '../../components/shop.tsx'
import { WriteReview } from './WriteReview.tsx'
import { api } from '../../lib/api.ts'
import { formatINR } from '../../lib/format.ts'
import { compareList, useCompareList } from '../../lib/compareList.ts'
import { useApi } from '../../lib/useApi.ts'
import { useTitle } from '../../lib/title.ts'
import { NotFound } from '../NotFound.tsx'
import { dimensions, findVariant, initialSelection, isAvailable, type Dim, type Selection } from './variants.ts'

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
  const justListed = params.get('listed') === '1'

  useTitle(p.name)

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
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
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
        <div>
          <div className="aspect-[4/5] overflow-hidden rounded-2xl bg-mist">
            <img src={sized(image, 1000)} alt={p.name} className="h-full w-full object-cover" />
          </div>
          {/* photos in visitors' shops were uploaded by people, so anyone can report them */}
          {!p.seller.isSeed && <ReportButton key={image} url={image} className="mt-2" />}
          {gallery.length > 1 && (
            <div className="mt-3 flex gap-3">
              {gallery.map((g) => (
                <button key={g} onClick={() => setImage(g)} className={`h-20 w-16 overflow-hidden rounded-lg border-2 ${g === image ? 'border-ink' : 'border-transparent'}`} aria-label="Show this photo">
                  <img src={sized(g, 160)} alt="" className="h-full w-full object-cover" />
                </button>
              ))}
            </div>
          )}
        </div>

        <div>
          <p className="text-sm uppercase tracking-wider text-neutral-500">
            {p.brand} · sold by{' '}
            <Link to={`/shops/${p.seller.slug}`} className="text-ink underline-offset-4 hover:underline">
              {p.seller.name}
            </Link>
            , {p.seller.city}
          </p>
          <h1 className="mt-2 font-display text-4xl font-light leading-tight">{p.name}</h1>
          {p.reviewCount > 0 && (
            <a href="#reviews" className="mt-3 inline-flex items-center gap-2 text-sm text-neutral-600 hover:text-ink">
              <Stars rating={p.rating} /> {p.rating.toFixed(1)} · {p.reviewCount} reviews
            </a>
          )}
          <div className="mt-5">
            <Price price={price} mrp={mrp} size="lg" />
            {discountPercent(price, mrp) > 0 && <p className="mt-1 text-sm text-neutral-500">Inclusive of all taxes. You save {formatINR(mrp - price)}.</p>}
          </div>

          <div className="mt-8 space-y-6">
            {dims.map(({ dim, values }) => (
              <fieldset key={dim} className="min-w-0">
                <legend className="mb-2 text-sm">
                  <span className="font-medium">{dim === 'option' ? (p.optionLabel ?? 'Option') : DIM_LABEL[dim]}</span>
                  {sel[dim] && <span className="text-neutral-500">: {sel[dim]}</span>}
                </legend>
                <div className="flex flex-wrap gap-2">
                  {values.map((value) => {
                    const on = sel[dim] === value
                    const ok = isAvailable(p.variants, sel, dim, value)
                    const delta = dim !== 'color' && dims.length === 1 ? (p.variants.find((v) => v[dim] === value)?.price ?? p.price) - p.price : 0
                    return (
                      <button
                        key={value}
                        type="button"
                        aria-pressed={on}
                        onClick={() => {
                          setMsg(null)
                          // picking a value that's sold out with the current choice clears the clashing choice
                          setSel((s) => (ok ? { ...s, [dim]: value } : { [dim]: value }))
                        }}
                        className={`relative min-w-12 rounded-lg border px-3 py-2 text-sm transition ${on ? 'border-ink bg-ink text-paper' : 'border-neutral-300 hover:border-ink'} ${!ok && !on ? 'text-neutral-400 line-through decoration-neutral-400' : ''}`}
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
            <div className="flex items-center rounded-lg border border-neutral-300" aria-label="Quantity">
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
            <button onClick={() => go('add')} disabled={busy !== null || variant?.stock === 0} className="flex-1 rounded-lg bg-ink px-6 py-3.5 font-medium text-paper hover:bg-charcoal disabled:opacity-50">
              {busy === 'add' ? 'Adding…' : 'Add to cart'}
            </button>
            <button onClick={() => go('buy')} disabled={busy !== null || variant?.stock === 0} className="rounded-lg border border-ink px-6 py-3.5 font-medium hover:bg-mist disabled:opacity-50">
              {busy === 'buy' ? 'One moment…' : 'Buy now'}
            </button>
          </div>
          {msg && (
            <p role="alert" className="mt-3 text-sm text-red-600">
              {msg}
            </p>
          )}

          <ul className="mt-8 space-y-3 rounded-2xl bg-mist p-5 text-sm">
            <li>
              <strong>Delivery:</strong> {price * qty > FREE_DELIVERY_THRESHOLD ? 'Free delivery on this order.' : `₹49, or free on orders over ₹${FREE_DELIVERY_THRESHOLD}.`}
              <PinCheck />
            </li>
            <li>
              <strong>Returns:</strong> {p.returnable ? '7-day returns and exchanges.' : `${p.categoryName} can't be returned once delivered, for hygiene and copyright reasons.`}
            </li>
            <li>
              <strong>Payment:</strong> UPI, cards or cash on delivery.
            </li>
          </ul>

          <div className="flex flex-wrap items-center gap-x-4">
            <AskSylvie text={`About the ${p.name}: `} label="Ask Sylvie about this" />
            <CompareButton id={p.id} />
            <WishButton productId={p.id} name={p.name} withLabel className="mt-4 rounded-full border border-neutral-300 px-4 py-2 text-sm hover:border-ink" />
          </div>

          <div className="mt-8">
            <h2 className="text-sm font-medium">About this item</h2>
            <p className="mt-2 leading-relaxed text-neutral-700">{p.description}</p>
          </div>
        </div>
      </div>

      <Reviews p={p} />
    </div>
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
    <div className="mt-6 max-w-3xl rounded-2xl bg-mist p-5">
      <h3 className="text-sm font-medium">Customers say</h3>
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
      <p className="mt-3 text-xs text-neutral-500">Summarised by Sylvie from {s.count} reviews. It can get things wrong: the reviews below are the real thing.</p>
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
    <section id="reviews" className="mt-20 border-t border-neutral-200 pt-12" aria-labelledby="rev-h">
      <h2 id="rev-h" className="font-display text-4xl font-light">
        Reviews
      </h2>
      {p.reviewSummary && <CustomersSay s={p.reviewSummary} />}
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
        <div className="mt-8 grid grid-cols-1 gap-12 lg:grid-cols-[280px_1fr]">
          {/* the summary comes from the server; a review just posted shows up in it on the next visit */}
          <div hidden={p.reviewCount === 0}>
            <p className="font-display text-6xl">{p.rating.toFixed(1)}</p>
            <Stars rating={p.rating} size={18} className="mt-2" />
            <p className="mt-1 text-sm text-neutral-500">{total} reviews</p>
            <ul className="mt-6 space-y-2">
              {([5, 4, 3, 2, 1] as const).map((r) => (
                <li key={r} className="flex items-center gap-3 text-sm">
                  <span className="w-6">{r}★</span>
                  <span className="h-2 flex-1 overflow-hidden rounded-full bg-mist">
                    <span className="block h-full rounded-full bg-saffron" style={{ width: `${(p.ratingBreakdown[r] / total) * 100}%` }} />
                  </span>
                  <span className="w-8 text-right text-neutral-500">{p.ratingBreakdown[r]}</span>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <label className="flex items-center gap-2 text-sm">
              <span className="text-neutral-500">Sort</span>
              <select
                value={sort}
                onChange={(e) => {
                  const s = e.target.value as typeof sort
                  setSort(s)
                  load(s, 0)
                }}
                className="rounded-full border border-neutral-300 bg-paper px-3 py-1.5"
              >
                <option value="new">Newest</option>
                <option value="high">Highest rated</option>
                <option value="low">Lowest rated</option>
              </select>
            </label>
            <ul className="mt-6 divide-y divide-neutral-200">
              {reviews.map((r) => (
                <li key={r.id} className="py-6">
                  <div className="flex items-center gap-3">
                    <Stars rating={r.rating} size={13} />
                    <p className="font-medium">{r.title}</p>
                  </div>
                  <p className="mt-2 text-neutral-700">{r.body}</p>
                  {r.images.length > 0 && (
                    <ul className="mt-3 flex flex-wrap gap-3" aria-label="Photos from this review">
                      {r.images.map((img) => (
                        <li key={img}>
                          <a href={sized(img, 1600)} target="_blank" rel="noreferrer">
                            <img src={sized(img, 200)} alt={`Photo from ${r.author}`} className="h-24 w-24 rounded-lg bg-mist object-cover" loading="lazy" />
                          </a>
                          <ReportButton url={img} className="mt-1" />
                        </li>
                      ))}
                    </ul>
                  )}
                  <p className="mt-2 text-xs text-neutral-500">
                    {r.author} · {new Date(r.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
                    {r.verified && <span className="ml-2 text-green-700">✓ Verified purchase</span>}
                  </p>
                </li>
              ))}
            </ul>
            {more && (
              <button onClick={() => load(sort, reviews.length)} disabled={busy} className="mt-4 rounded-full border border-neutral-300 px-5 py-2 text-sm hover:border-ink disabled:opacity-50">
                {busy ? 'Loading…' : 'Show more reviews'}
              </button>
            )}
          </div>
        </div>
      )}
    </section>
  )
}

function ProductSkeleton() {
  return (
    <div className="mx-auto grid max-w-7xl gap-10 px-4 py-14 sm:px-6 lg:grid-cols-2" aria-busy="true">
      <div className="aspect-[4/5] animate-pulse rounded-2xl bg-mist" />
      <div className="space-y-4">
        <div className="h-4 w-1/3 animate-pulse rounded bg-mist" />
        <div className="h-10 w-4/5 animate-pulse rounded bg-mist" />
        <div className="h-8 w-1/4 animate-pulse rounded bg-mist" />
        <div className="h-24 animate-pulse rounded bg-mist" />
      </div>
    </div>
  )
}
