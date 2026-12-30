import { Link } from 'react-router'
import { WishButton } from './WishButton.tsx'
import { sized } from '../../shared/images.ts'
import { discountPercent, type ProductCard as Card } from '../../shared/shop.ts'
import { formatINR } from '../lib/format.ts'

export function Stars({ rating, size = 14, className = '' }: { rating: number; size?: number; className?: string }) {
  const pct = Math.max(0, Math.min(100, (rating / 5) * 100))
  const row = (fill: string) => (
    <span className="flex" style={{ color: fill }}>
      {[0, 1, 2, 3, 4].map((i) => (
        <svg key={i} width={size} height={size} viewBox="0 0 20 20" fill="currentColor" aria-hidden>
          <path d="M10 1.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L10 14.9l-5.2 2.7 1-5.8L1.5 7.7l5.9-.9z" />
        </svg>
      ))}
    </span>
  )
  return (
    <span className={`relative inline-flex ${className}`} role="img" aria-label={`${rating.toFixed(1)} out of 5 stars`}>
      {row('#e5e5e5')}
      <span className="absolute inset-0 overflow-hidden" style={{ width: `${pct}%` }}>
        {row('#f28c28')}
      </span>
    </span>
  )
}

export function VerifiedTick() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" role="img" aria-label="Verified purchase" className="shrink-0">
      <circle cx="12" cy="12" r="10" fill="#15803d" />
      <path d="M7 12l4 4 6-7" fill="none" stroke="#fff" strokeWidth="2" />
    </svg>
  )
}

export function Price({ price, mrp, size = 'md' }: { price: number; mrp: number; size?: 'md' | 'lg' }) {
  const off = discountPercent(price, mrp)
  return (
    <span className="flex flex-wrap items-baseline gap-x-2">
      <span className={size === 'lg' ? 'text-3xl font-bold' : 'text-lg font-bold'}>{formatINR(price)}</span>
      {off > 0 && (
        <>
          <span className={`text-neutral-600 line-through ${size === 'lg' ? 'text-lg' : 'text-sm'}`}>
            <span className="sr-only">MRP </span>
            {formatINR(mrp)}
          </span>
          <span className={`self-center rounded-full bg-red-100 font-medium text-red-700 ${size === 'lg' ? 'px-3 py-1 text-sm' : 'px-2 py-0.5 text-xs'}`}>
            <span aria-hidden>-{off}%</span>
            <span className="sr-only">{off}% off</span>
          </span>
        </>
      )}
    </span>
  )
}

export function ProductCard({ p, eager = false }: { p: Card; eager?: boolean }) {
  // The heart sits beside the link (not inside it): a button inside a link isn't valid.
  return (
    <div className="relative">
    <WishButton productId={p.id} name={p.name} className="absolute right-2 top-2 z-10 rounded-full bg-paper/90 p-2 shadow-sm hover:bg-paper" />
    <Link to={`/p/${p.slug}`} className="group block">
      <div className="relative aspect-square overflow-hidden rounded-[20px] bg-mist">
        <img
          src={sized(p.image, 480)}
          srcSet={`${sized(p.image, 320)} 320w, ${sized(p.image, 480)} 480w, ${sized(p.image, 720)} 720w`}
          sizes="(min-width: 1024px) 22vw, (min-width: 640px) 30vw, 46vw"
          alt=""
          loading={eager ? 'eager' : 'lazy'}
          className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.04]"
        />
        {!p.inStock && <span className="absolute left-3 top-3 rounded-full bg-ink/85 px-2.5 py-1 text-xs font-medium text-paper">Sold out</span>}
      </div>
      <div className="mt-3 space-y-1">
        <h3 className="line-clamp-2 font-bold leading-snug group-hover:underline group-hover:underline-offset-4">{p.name}</h3>
        <p className="text-xs text-neutral-600">{p.sellerName}</p>
        {p.reviewCount > 0 && (
          <p className="flex items-center gap-1.5 text-xs text-neutral-600">
            <Stars rating={p.rating} size={12} />
            <span>
              {p.rating.toFixed(1)} ({p.reviewCount})
            </span>
          </p>
        )}
        <Price price={p.price} mrp={p.mrp} />
      </div>
    </Link>
    </div>
  )
}

export function CardSkeleton() {
  return (
    <div aria-hidden>
      <div className="aspect-square animate-pulse rounded-[20px] bg-mist" />
      <div className="mt-3 h-3 w-1/3 animate-pulse rounded bg-mist" />
      <div className="mt-2 h-4 w-4/5 animate-pulse rounded bg-mist" />
      <div className="mt-2 h-4 w-1/4 animate-pulse rounded bg-mist" />
    </div>
  )
}

export function ProductGrid({ products, loading, columns = 'lg:grid-cols-4', count = 8 }: { products?: Card[]; loading?: boolean; columns?: string; count?: number }) {
  return (
    <div className={`grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 ${columns}`}>
      {loading && !products?.length ? Array.from({ length: count }, (_, i) => <CardSkeleton key={i} />) : products?.map((p, i) => <ProductCard key={p.id} p={p} eager={i < 4} />)}
    </div>
  )
}
