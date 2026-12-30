import { Link, useLocation } from 'react-router'
import { STORE_CATEGORIES } from '../../shared/market.ts'
import { useChat } from '../chat/context.ts'

const PROMPTS = ['A cotton kurta under ₹1,500 for office', 'Earbuds with good battery, below ₹2,000', 'Where is my order?', 'Gift for my dad who loves cricket']

const COLUMNS: { title: string; links: { to: string; label: string }[] }[] = [
  { title: 'Shop', links: STORE_CATEGORIES.map((c) => ({ to: `/shop/${c.id}`, label: c.name })) },
  {
    title: 'Help',
    links: [
      { to: '/help', label: 'Help Center' },
      { to: '/help/delivery', label: 'Delivery' },
      { to: '/help/returns', label: 'Returns' },
      { to: '/help/refunds', label: 'Refunds' },
      { to: '/tickets/lookup', label: 'Find a ticket' },
    ],
  },
  {
    title: 'Account',
    links: [
      { to: '/account', label: 'My account' },
      { to: '/orders', label: 'My orders' },
      { to: '/wishlist', label: 'My wishlist' },
      { to: '/account/sylvie', label: 'What Sylvie knows' },
    ],
  },
  {
    title: 'About',
    links: [
      { to: '/sell', label: 'Sell on ShopEazyyy' },
      { to: '/privacy', label: 'Privacy' },
    ],
  },
]

// Pages where someone is in the middle of something: no banner there.
const NO_BANNER = /^\/(checkout|signin|signup|forgot-password|ask)(\/|$)/

export function Footer() {
  const { pathname } = useLocation()
  const banner = !NO_BANNER.test(pathname)
  return (
    <footer className={`print:hidden ${banner ? 'mt-20' : 'mt-12'}`}>
      {/* the black banner sits half on the page and half on the grey footer */}
      {banner && (
        <div className="bg-linear-to-b from-transparent from-50% to-mist to-50% px-4 sm:px-6">
          <SylvieBanner />
        </div>
      )}
      <div className="bg-mist">
        <div className="mx-auto max-w-7xl px-4 pt-12 sm:px-6">
          <div className="grid grid-cols-2 gap-x-6 gap-y-10 sm:grid-cols-4 lg:grid-cols-[1.6fr_1fr_1fr_1fr_1fr]">
            <div className="col-span-2 sm:col-span-4 lg:col-span-1">
              <p className="heavy text-2xl">ShopEazyyy</p>
              <p className="mt-4 max-w-xs text-sm leading-relaxed text-neutral-600">Nine independent Indian shops in one place. This is a portfolio demo: all products, people and orders are fake.</p>
            </div>
            {COLUMNS.map((c) => (
              <nav key={c.title} aria-label={`${c.title} links`}>
                <h2 className="text-sm font-medium uppercase tracking-[0.2em]">{c.title}</h2>
                <ul className="mt-3 text-sm text-neutral-600">
                  {c.links.map((l) => (
                    <li key={l.to}>
                      <Link to={l.to} className="inline-block py-1.5 hover:text-ink hover:underline">
                        {l.label}
                      </Link>
                    </li>
                  ))}
                  {c.title === 'About' && (
                    <li>
                      <a href="https://github.com/mrigangshukla/shopeazyyy" className="inline-block py-1.5 hover:text-ink hover:underline">
                        Source code
                      </a>
                    </li>
                  )}
                </ul>
              </nav>
            ))}
          </div>
          {/* room at the bottom for the floating "Ask Sylvie" button, so it doesn't cover the links */}
          <p className="mt-10 border-t border-neutral-300 pb-28 pt-5 text-sm text-neutral-600">ShopEazyyy, 2026. No real payments, no real deliveries.</p>
        </div>
      </div>
    </footer>
  )
}

function SylvieBanner() {
  const { setOpen, send } = useChat()
  return (
    <section aria-labelledby="sylvie-h" className="mx-auto grid max-w-[77rem] items-center gap-8 rounded-[20px] bg-ink px-6 py-9 text-paper sm:px-12 lg:grid-cols-[1.2fr_1fr] lg:px-16">
      <div>
        <h2 id="sylvie-h" className="heavy text-3xl uppercase sm:text-4xl">
          Not sure? <span className="text-saffron">Ask Sylvie.</span>
        </h2>
        <p className="mt-4 max-w-lg text-neutral-300">Tell her your budget and the occasion. She finds products, checks sizing in the reviews, and sorts out orders and returns, in English or Hinglish.</p>
        <button onClick={() => setOpen(true)} className="mt-6 w-full rounded-full bg-paper px-8 py-3 font-medium text-ink hover:bg-neutral-200 sm:w-auto">
          Chat with Sylvie
        </button>
      </div>
      <ul className="grid gap-2.5" aria-label="Questions to try">
        {PROMPTS.map((p) => (
          <li key={p}>
            <button onClick={() => void send(p)} className="w-full rounded-full border border-white/25 px-5 py-2.5 text-left text-[15px] hover:border-saffron hover:bg-white/10">
              {p}
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}
