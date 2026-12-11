import { useState } from 'react'
import { Link } from 'react-router'
import { sized } from '../../shared/images.ts'
import type { ProductCard as Card } from '../../shared/shop.ts'
import { useChat } from '../chat/context.ts'
import { ProductGrid, Stars } from '../components/shop.tsx'
import { pad, useCountdown } from '../lib/countdown.ts'
import { useApi } from '../lib/useApi.ts'

interface HomeData {
  categories: { id: string; name: string; count: number; image: string }[]
  deals: Card[]
  dealsEndAt: string
  newArrivals: Record<string, Card[]>
  bestsellers: Card[]
  testimonials: { author: string; title: string; body: string; rating: number; product: string; slug: string; image: string }[]
}

const SYLVIE_PROMPTS = ['A cotton kurta under ₹1,500 for office', 'Earbuds with good battery, below ₹2,000', 'Where is my order?', 'Gift for my dad who loves cricket']

export function Home() {
  const { data, loading } = useApi<HomeData>('catalog/home')
  const { setOpen, send } = useChat()
  const hero = data?.bestsellers.slice(0, 3) ?? []

  return (
    <div>
      {/* hero */}
      <section className="mx-auto grid max-w-7xl items-center gap-10 px-4 pb-16 pt-10 sm:px-6 lg:grid-cols-[1.1fr_1fr] lg:pt-16">
        <div>
          <p className="text-xs uppercase tracking-[0.3em] text-saffron-ink">Nine independent Indian shops</p>
          <h1 className="mt-5 font-display text-5xl font-light leading-[1.05] sm:text-6xl lg:text-7xl">
            Everyday things, <em className="font-normal italic">made easy</em> to find.
          </h1>
          <p className="mt-6 max-w-lg text-lg text-neutral-600">Handloom kurtas from Jaipur, cricket bats from Jalandhar, books from Kolkata. And Sylvie, who'll help you choose, in English or Hinglish.</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link to="/shop" className="rounded-full bg-ink px-6 py-3 font-medium text-paper hover:bg-charcoal">
              Shop now
            </Link>
            <button onClick={() => setOpen(true)} className="rounded-full border border-neutral-300 px-6 py-3 font-medium hover:border-ink">
              Ask Sylvie
            </button>
          </div>
          <dl className="mt-12 grid max-w-md grid-cols-3 gap-6 border-t border-neutral-200 pt-6">
            {[
              ['240', 'products'],
              ['2.8k', 'reviews'],
              ['₹499', 'free delivery over'],
            ].map(([n, l]) => (
              <div key={l}>
                <dt className="sr-only">{l}</dt>
                <dd className="font-display text-3xl">{n}</dd>
                <dd className="text-xs text-neutral-500">{l}</dd>
              </div>
            ))}
          </dl>
        </div>
        <div className="grid h-[420px] grid-cols-2 grid-rows-2 gap-3 sm:h-[520px]">
          {[0, 1, 2].map((i) => {
            const p = hero[i]
            return (
              <Link
                key={i}
                to={p ? `/p/${p.slug}` : '/shop'}
                className={`group relative overflow-hidden rounded-2xl bg-mist ${i === 0 ? 'row-span-2' : ''}`}
                aria-label={p && i === 0 ? undefined : (p?.name ?? 'Shop')}
              >
                {p && <img src={sized(p.image, i === 0 ? 720 : 480)} alt="" className="h-full w-full object-cover transition duration-700 group-hover:scale-105" />}
                {p && i === 0 && (
                  <span className="absolute bottom-4 left-4 right-4 rounded-xl bg-paper/90 p-3 text-sm backdrop-blur">
                    <span className="block text-xs text-neutral-500">Bestseller</span>
                    <span className="line-clamp-1 font-medium">{p.name}</span>
                  </span>
                )}
              </Link>
            )
          })}
        </div>
      </section>

      {/* categories */}
      <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6" aria-labelledby="cat-h">
        <div className="flex items-end justify-between">
          <h2 id="cat-h" className="font-display text-4xl font-light">
            Shop by category
          </h2>
          <Link to="/shop" className="text-sm underline underline-offset-4">
            View all
          </Link>
        </div>
        <div className="mt-8 grid auto-rows-[160px] grid-cols-2 gap-3 sm:auto-rows-[200px] md:grid-cols-4">
          {(data?.categories ?? Array.from({ length: 8 }, (_, i) => ({ id: String(i), name: '', count: 0, image: '' }))).map((c, i) => (
            <Link
              key={c.id}
              to={`/shop/${c.id}`}
              className={`group relative overflow-hidden rounded-2xl bg-mist ${i === 0 ? 'md:col-span-2 md:row-span-2' : ''} ${i === 3 ? 'md:row-span-2' : ''}`}
            >
              {c.image && <img src={sized(c.image, i === 0 ? 900 : 480)} alt="" loading="lazy" className="h-full w-full object-cover transition duration-700 group-hover:scale-105" />}
              <span className="absolute inset-0 bg-gradient-to-t from-ink/70 via-ink/10 to-transparent" />
              {c.name && (
                <span className="absolute bottom-4 left-4 text-paper">
                  <span className={`block font-display ${i === 0 ? 'text-4xl' : 'text-2xl'}`}>{c.name}</span>
                  <span className="text-xs text-neutral-200">{c.count} products</span>
                </span>
              )}
            </Link>
          ))}
        </div>
      </section>

      <Deals deals={data?.deals} endsAt={data?.dealsEndAt} loading={loading} />

      <NewArrivals data={data?.newArrivals} categories={data?.categories ?? []} loading={loading} />

      {/* Ask Sylvie */}
      <section id="ask-sylvie" className="bg-ink text-paper">
        <div className="mx-auto grid max-w-7xl gap-10 px-4 py-20 sm:px-6 lg:grid-cols-2">
          <div>
            <p className="text-xs uppercase tracking-[0.3em] text-saffron">Meet Sylvie</p>
            <h2 className="mt-4 font-display text-5xl font-light leading-tight">Ask for what you want, the way you'd say it.</h2>
            <p className="mt-6 max-w-md text-neutral-400">Sylvie finds products by colour, budget and occasion, checks reviews for sizing, tracks your orders and sorts out returns. Chat with her or give her a call from your browser.</p>
            <p className="mt-6 text-sm text-neutral-400">Tap a question to try it, or tap the phone in the chat to talk to her (Chrome or Edge).</p>
          </div>
          <ul className="grid content-center gap-3">
            {SYLVIE_PROMPTS.map((p) => (
              <li key={p}>
                <button onClick={() => void send(p)} className="w-full rounded-2xl border border-white/10 bg-white/5 px-5 py-4 text-left text-lg hover:border-saffron/60 hover:bg-white/10">
                  <span className="text-saffron">“</span>
                  {p}
                  <span className="text-saffron">”</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* selling points */}
      <section className="border-b border-neutral-200">
        <ul className="mx-auto grid max-w-7xl grid-cols-2 gap-6 px-4 py-10 text-sm sm:px-6 md:grid-cols-4">
          {[
            ['Free delivery', 'On orders over ₹499'],
            ['7-day returns', 'Except books and beauty'],
            ['Cash on delivery', 'Or UPI and cards'],
            ['Help anytime', 'Sylvie, on chat or call'],
          ].map(([t, d]) => (
            <li key={t}>
              <p className="font-medium">{t}</p>
              <p className="text-neutral-500">{d}</p>
            </li>
          ))}
        </ul>
      </section>

      {/* testimonials */}
      {!!data?.testimonials.length && (
        <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6" aria-labelledby="t-h">
          <h2 id="t-h" className="font-display text-4xl font-light">
            What shoppers say
          </h2>
          <div className="mt-8 grid grid-cols-1 gap-4 md:grid-cols-3">
            {data.testimonials.map((t, i) => (
              <figure key={i} className="flex flex-col rounded-2xl bg-mist p-6">
                <Stars rating={t.rating} />
                <blockquote className="mt-4 flex-1">
                  <p className="font-display text-xl">{t.title}</p>
                  <p className="mt-2 text-neutral-600">{t.body}</p>
                </blockquote>
                <figcaption className="mt-6 flex items-center gap-3 text-sm">
                  <img src={sized(t.image, 96)} alt="" className="h-10 w-10 rounded-lg object-cover" />
                  <span>
                    <span className="block font-medium">{t.author}</span>
                    <Link to={`/p/${t.slug}`} className="line-clamp-1 text-neutral-600 hover:underline">
                      {t.product}
                    </Link>
                  </span>
                </figcaption>
              </figure>
            ))}
          </div>
        </section>
      )}
    </div>
  )
}

function Deals({ deals, endsAt, loading }: { deals?: Card[]; endsAt?: string; loading: boolean }) {
  const c = useCountdown(endsAt)
  return (
    <section className="bg-mist py-16" aria-labelledby="deals-h">
      <div className="mx-auto max-w-7xl px-4 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <div>
            <h2 id="deals-h" className="font-display text-4xl font-light">
              Deals of the day
            </h2>
            <p className="mt-2 text-neutral-600">Fresh picks every midnight. At least 20% off, all in stock.</p>
          </div>
          {endsAt && (
            <div className="flex items-center gap-2" aria-label={`Ends in ${c.hours} hours ${c.minutes} minutes`}>
              <span className="mr-1 text-sm text-neutral-600">Ends in</span>
              {[c.hours, c.minutes, c.seconds].map((n, i) => (
                <span key={i} className="grid h-12 w-12 place-items-center rounded-lg bg-ink font-display text-xl text-paper tabular-nums" aria-hidden>
                  {pad(n)}
                </span>
              ))}
            </div>
          )}
        </div>
        <div className="mt-8">
          <ProductGrid products={deals} loading={loading} />
        </div>
      </div>
    </section>
  )
}

function NewArrivals({ data, categories, loading }: { data?: Record<string, Card[]>; categories: { id: string; name: string }[]; loading: boolean }) {
  const [tab, setTab] = useState('womens')
  const tabs = categories.filter((c) => ['womens', 'mens', 'footwear', 'electronics', 'home', 'beauty'].includes(c.id))
  return (
    <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6" aria-labelledby="new-h">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h2 id="new-h" className="font-display text-4xl font-light">
          New arrivals
        </h2>
        <div role="tablist" aria-label="Category" className="flex flex-wrap gap-2">
          {tabs.map((c) => (
            <button
              key={c.id}
              role="tab"
              aria-selected={tab === c.id}
              onClick={() => setTab(c.id)}
              className={`rounded-full px-4 py-2 text-sm transition ${tab === c.id ? 'bg-ink text-paper' : 'bg-mist text-neutral-700 hover:bg-neutral-200'}`}
            >
              {c.name}
            </button>
          ))}
        </div>
      </div>
      <div className="mt-8" role="tabpanel">
        <ProductGrid products={data?.[tab]} loading={loading} />
      </div>
      <div className="mt-10 text-center">
        <Link to={`/shop/${tab}?sort=new`} className="inline-block rounded-full border border-neutral-300 px-6 py-3 text-sm font-medium hover:border-ink">
          See all new {categories.find((c) => c.id === tab)?.name ?? ''}
        </Link>
      </div>
    </section>
  )
}
