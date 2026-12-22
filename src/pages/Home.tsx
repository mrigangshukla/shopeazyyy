import { useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { sized } from '../../shared/images.ts'
import type { ProductCard as Card } from '../../shared/shop.ts'
import { useChat } from '../chat/context.ts'
import { ProductGrid, Stars } from '../components/shop.tsx'
import { pad, useCountdown } from '../lib/countdown.ts'
import { useApi } from '../lib/useApi.ts'

interface Testimonial { author: string; title: string; body: string; rating: number; product: string; slug: string; image: string }
interface HomeData {
  categories: { id: string; name: string; count: number; image: string }[]
  deals: Card[]
  dealsEndAt: string
  newArrivals: Record<string, Card[]>
  bestsellers: Card[]
  shops: { slug: string; name: string }[]
  testimonials: Testimonial[]
}

// Pexels photo 8770965, copied to our Cloudinary by scripts/upload-hero.ts
const HERO = 'https://res.cloudinary.com/djei3xq9j/image/upload/v1797943572/shopeazyyy/site/hero-shopping.jpg'

export function Home() {
  const { data, loading } = useApi<HomeData>('catalog/home')
  return (
    <div>
      <Hero />
      <ShopStrip shops={data?.shops} />
      <NewArrivals data={data?.newArrivals} categories={data?.categories ?? []} loading={loading} />
      <div className="mx-auto max-w-7xl px-4 sm:px-6">
        <hr className="border-neutral-200" />
      </div>
      <Section id="top-h" title="Top selling">
        <ProductGrid products={data?.bestsellers.slice(0, 4)} loading={loading} count={4} />
        <ViewAll to="/shop" label="View all top selling products" />
      </Section>
      <Categories categories={data?.categories} />
      <Deals deals={data?.deals} endsAt={data?.dealsEndAt} loading={loading} />
      {!!data?.testimonials.length && <Testimonials items={data.testimonials} />}
      <Promises />
    </div>
  )
}

function Hero() {
  const { setOpen } = useChat()
  return (
    <section className="overflow-hidden bg-mist">
      <div className="mx-auto grid max-w-7xl lg:min-h-[440px] lg:grid-cols-2 xl:min-h-[600px]">
        <div className="px-4 pt-10 sm:px-6 lg:self-center lg:py-10 xl:py-16">
          <h1 className="heavy text-[min(2.5rem,11vw)] uppercase sm:text-6xl lg:text-[2.9rem] xl:text-[4rem]">
            Shop desi.
            <br />
            Shop easy.
          </h1>
          <p className="mt-6 max-w-lg text-neutral-600 sm:text-lg">Handloom kurtas from Jaipur, cricket bats from Jalandhar, books from Kolkata. And Sylvie, who'll help you choose, in English or Hinglish.</p>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <Link to="/shop" className="rounded-full bg-ink px-14 py-4 text-center font-medium text-paper hover:bg-charcoal">
              Shop now
            </Link>
            <button onClick={() => setOpen(true)} className="rounded-full border border-neutral-400 px-10 py-4 font-medium hover:border-ink">
              Ask Sylvie
            </button>
          </div>
          <dl className="mt-10 flex flex-wrap gap-y-4 divide-x divide-neutral-300">
            {[
              ['9', 'Independent shops'],
              ['240+', 'Products'],
              ['2,800+', 'Customer reviews'],
            ].map(([n, l]) => (
              <div key={l} className="flex flex-col-reverse px-4 first:pl-0 sm:px-8 lg:px-5 xl:px-8">
                <dt className="text-xs text-neutral-600 sm:text-sm">{l}</dt>
                <dd className="text-2xl font-bold sm:text-4xl lg:text-3xl xl:text-4xl">{n}</dd>
              </div>
            ))}
          </dl>
        </div>
        {/* The photo's white background is multiplied into the grey, its left edge fades out, and on wide
            screens it runs to the edge of the window, so there's no box around it. */}
        <div className="relative mt-6 h-80 sm:h-[460px] lg:mt-0 lg:h-auto">
          <img
            src={sized(HERO, 1200)}
            srcSet={`${sized(HERO, 640)} 640w, ${sized(HERO, 1200)} 1200w, ${sized(HERO, 1800)} 1800w`}
            sizes="(min-width: 1024px) 50vw, 100vw"
            alt="Two smiling friends holding up their shopping bags"
            fetchPriority="high"
            className="absolute inset-y-0 left-0 h-full w-full object-cover object-[50%_15%] mix-blend-multiply brightness-105 lg:w-[calc(100%+max(0px,(100vw-80rem)/2))] lg:max-w-none lg:mask-l-from-88%"
          />
          <Sparkle className="absolute right-6 top-8 h-12 w-12 lg:right-[calc(1.5rem-max(0px,(100vw-80rem)/2))] lg:h-20 lg:w-20" />
          <Sparkle className="absolute left-4 top-6 h-8 w-8 lg:hidden xl:-left-6 xl:top-24 xl:block xl:h-12 xl:w-12" />
        </div>
      </div>
    </section>
  )
}

function Sparkle({ className }: { className: string }) {
  return (
    <svg viewBox="0 0 40 40" className={`text-saffron ${className}`} fill="currentColor" aria-hidden>
      <path d="M20 0Q22 18 40 20Q22 22 20 40Q18 22 0 20Q18 18 20 0z" />
    </svg>
  )
}

/** Our shops' names, where a fashion template would list brands. */
function ShopStrip({ shops }: { shops?: HomeData['shops'] }) {
  return (
    <nav aria-label="Our shops" className="min-h-32 bg-ink text-paper">
      <ul className="mx-auto flex max-w-7xl flex-wrap items-center justify-center gap-x-8 gap-y-2 px-4 py-8 sm:gap-x-9 sm:gap-y-4 sm:px-6">
        {shops?.map((s) => (
          <li key={s.slug}>
            <Link to={`/shops/${s.slug}`} className="heavy inline-block py-1 text-sm uppercase hover:text-saffron sm:text-[17px]">
              {s.name}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  )
}

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:py-16" aria-labelledby={id}>
      <h2 id={id} className="heavy text-center text-3xl uppercase sm:text-5xl">
        {title}
      </h2>
      <div className="mt-8 lg:mt-12">{children}</div>
    </section>
  )
}

function ViewAll({ to, label }: { to: string; label: string }) {
  return (
    <div className="mt-9 text-center">
      <Link to={to} aria-label={label} className="inline-block w-full rounded-full border border-neutral-300 px-14 py-3.5 font-medium hover:border-ink sm:w-auto">
        View all
      </Link>
    </div>
  )
}

function NewArrivals({ data, categories, loading }: { data?: HomeData['newArrivals']; categories: HomeData['categories']; loading: boolean }) {
  const [tab, setTab] = useState('mens')
  const tabs = categories.filter((c) => ['womens', 'mens', 'footwear', 'electronics', 'home', 'beauty'].includes(c.id))
  return (
    <Section id="new-h" title="New arrivals">
      <div role="group" aria-label="Category" className="mb-8 flex min-h-10 flex-wrap justify-center gap-2">
        {tabs.map((c) => (
          <button
            key={c.id}
            aria-pressed={tab === c.id}
            onClick={() => setTab(c.id)}
            className={`rounded-full px-5 py-2 text-sm transition ${tab === c.id ? 'bg-ink text-paper' : 'bg-mist text-neutral-700 hover:bg-neutral-200'}`}
          >
            {c.name}
          </button>
        ))}
      </div>
      <ProductGrid products={data?.[tab]?.slice(0, 4)} loading={loading} count={4} />
      <ViewAll to={`/shop/${tab}?sort=new`} label={`View all new ${categories.find((c) => c.id === tab)?.name ?? 'arrivals'}`} />
    </Section>
  )
}

// Rows of 3, 2 and 3 tiles on a 4-column grid: these four are the wide ones.
const WIDE = new Set([1, 3, 4, 6])

function Categories({ categories }: { categories?: HomeData['categories'] }) {
  return (
    <section className="mx-auto max-w-7xl px-4 sm:px-6" aria-labelledby="cat-h">
      <div className="rounded-[20px] bg-mist px-4 py-10 sm:rounded-[40px] sm:px-10 lg:px-16 lg:py-16">
        <h2 id="cat-h" className="heavy text-center text-3xl uppercase sm:text-5xl">
          Browse by category
        </h2>
        <ul className="mt-8 grid auto-rows-[150px] grid-cols-2 gap-3 sm:auto-rows-[220px] sm:gap-5 md:grid-cols-4 lg:mt-12">
          {(categories ?? Array.from({ length: 8 }, (_, i) => ({ id: String(i), name: '', count: 0, image: '' }))).map((c, i) => (
            <li key={c.id} className={WIDE.has(i) ? 'md:col-span-2' : ''}>
              {c.name ? (
                <Link to={`/shop/${c.id}`} className="group relative block h-full overflow-hidden rounded-[20px] bg-paper">
                  <img src={sized(c.image, WIDE.has(i) ? 800 : 480)} alt="" loading="lazy" className="h-full w-full object-cover transition duration-700 group-hover:scale-105" />
                  <span className="absolute left-3 top-3 rounded-full bg-paper px-3.5 py-1.5 text-sm font-bold sm:left-4 sm:top-4 sm:text-lg">{c.name}</span>
                </Link>
              ) : (
                <span className="block h-full animate-pulse rounded-[20px] bg-paper" />
              )}
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}

function Deals({ deals, endsAt, loading }: { deals?: Card[]; endsAt?: string; loading: boolean }) {
  const c = useCountdown(endsAt)
  return (
    <Section id="deals-h" title="Deals of the day">
      <div className="-mt-4 mb-10 flex flex-col items-center gap-5 text-center lg:-mt-7">
        <p className="text-neutral-600">Fresh picks every midnight. At least 20% off, all in stock.</p>
        {endsAt && (
          <div className="flex items-center gap-2" role="img" aria-label={`Ends in ${c.hours} hours ${c.minutes} minutes`}>
            <span className="mr-1 text-sm text-neutral-600" aria-hidden>Ends in</span>
            {[c.hours, c.minutes, c.seconds].map((n, i) => (
              <span key={i} className="grid h-12 w-14 place-items-center rounded-full bg-ink text-xl font-bold text-paper tabular-nums" aria-hidden>
                {pad(n)}
              </span>
            ))}
          </div>
        )}
      </div>
      <ProductGrid products={deals} loading={loading} />
    </Section>
  )
}

/** Swipes on a phone; the arrows scroll it on a computer. It never moves by itself. */
function Testimonials({ items }: { items: Testimonial[] }) {
  const list = useRef<HTMLUListElement>(null)
  const move = (dir: 1 | -1) => {
    const el = list.current
    const card = el?.firstElementChild
    if (!el || !card) return
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    el.scrollBy({ left: dir * (card.getBoundingClientRect().width + 20), behavior: calm ? 'auto' : 'smooth' })
  }
  return (
    <section className="mx-auto max-w-7xl px-4 pb-14 sm:px-6" aria-labelledby="t-h">
      <div className="flex items-end justify-between gap-2">
        <h2 id="t-h" className="heavy text-2xl uppercase min-[380px]:text-3xl sm:text-5xl">
          Our happy customers
        </h2>
        <div className="flex gap-1">
          {([[-1, 'Previous reviews', 'M20 12H4M10 6l-6 6 6 6'], [1, 'More reviews', 'M4 12h16M14 6l6 6-6 6']] as const).map(([dir, label, d]) => (
            <button key={label} onClick={() => move(dir)} aria-label={label} className="rounded-full p-2 hover:bg-mist">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                <path d={d} />
              </svg>
            </button>
          ))}
        </div>
      </div>
      <ul ref={list} className="mt-8 flex snap-x snap-mandatory gap-5 overflow-x-auto pb-2 [scrollbar-width:none]">
        {items.map((t, i) => (
          <li key={i} className="flex w-[85%] shrink-0 snap-start flex-col rounded-[20px] border border-neutral-200 p-6 sm:w-[calc((100%-20px)/2)] lg:w-[calc((100%-40px)/3)]">
            <Stars rating={t.rating} size={20} />
            <p className="mt-4 flex items-center gap-1.5 text-lg font-bold">
              {t.author}
              <svg width="20" height="20" viewBox="0 0 24 24" role="img" aria-label="Verified purchase">
                <circle cx="12" cy="12" r="10" fill="#15803d" />
                <path d="M7 12l4 4 6-7" fill="none" stroke="#fff" strokeWidth="2" />
              </svg>
            </p>
            <p className="mt-2 flex-1 text-neutral-600">“{t.body}”</p>
            <Link to={`/p/${t.slug}`} className="mt-5 flex items-center gap-3 text-sm font-medium hover:underline">
              <img src={sized(t.image, 96)} alt="" loading="lazy" className="h-10 w-10 rounded-xl object-cover" />
              <span className="line-clamp-1">{t.product}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}

function Promises() {
  return (
    <section aria-label="Why shop here" className="mx-auto max-w-7xl px-4 sm:px-6">
      <ul className="grid grid-cols-2 gap-6 border-t border-neutral-200 py-10 md:grid-cols-4">
        {[
          ['Free delivery', 'On orders over ₹499'],
          ['7-day returns', 'Except books and beauty'],
          ['Cash on delivery', 'Or UPI and cards'],
          ['Help anytime', 'Sylvie, on chat or call'],
        ].map(([t, d]) => (
          <li key={t}>
            <p className="font-bold">{t}</p>
            <p className="text-sm text-neutral-600">{d}</p>
          </li>
        ))}
      </ul>
    </section>
  )
}
