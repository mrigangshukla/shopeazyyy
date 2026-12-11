// "Ask AI" results: the question from the header search, Sylvie's short answer, her Best pick and
// Picked-for-you products as large cards, and the other matches in the usual product grid.
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router'
import type { ChatEvent } from '../../shared/chat.ts'
import { DEFAULT_PHOTO_ASK } from '../../shared/photo.ts'
import { sized } from '../../shared/images.ts'
import { ReplyText } from '../chat/ChatWidget.tsx'
import { useChat } from '../chat/context.ts'
import { applyEvent, BADGE_TEXT, emptyReply, type ChatProduct, type Reply } from '../chat/stream.ts'
import { CardSkeleton, Price, ProductCard, Stars } from '../components/shop.tsx'
import { useTitle } from '../lib/title.ts'

/** Finished answers, so going back to a results page doesn't ask Sylvie again. */
const answered = new Map<string, Reply>()

function Feature({ p }: { p: ChatProduct }) {
  const why = p.why.filter((w) => !w.includes('★'))
  return (
    <Link to={`/p/${p.slug}`} className="group grid overflow-hidden rounded-2xl border border-neutral-200 bg-paper hover:border-ink sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <div className="relative aspect-[4/3] bg-mist sm:aspect-auto sm:min-h-72">
        <img src={sized(p.image, 720)} alt="" className="absolute inset-0 h-full w-full object-cover transition duration-500 group-hover:scale-[1.03]" />
      </div>
      <div className="flex flex-col gap-2 p-5 sm:p-6">
        <span className="flex flex-wrap gap-1.5">
          {p.badges.map((b) => (
            <span key={b} className={`rounded-full px-2.5 py-1 text-xs font-semibold ${b === 'best_pick' ? 'bg-saffron text-ink' : 'bg-ink text-paper'}`}>{BADGE_TEXT[b]}</span>
          ))}
        </span>
        <p className="text-xs uppercase tracking-wider text-neutral-500">{p.sellerName}</p>
        <h2 className="font-display text-2xl leading-tight group-hover:underline group-hover:underline-offset-4">{p.name}</h2>
        {p.reviewCount > 0 && (
          <p className="flex items-center gap-1.5 text-sm text-neutral-600"><Stars rating={p.rating} size={14} /> {p.rating.toFixed(1)} ({p.reviewCount} reviews)</p>
        )}
        <Price price={p.price} mrp={p.mrp} size="lg" />
        {why.length > 0 && (
          <ul className="mt-1 space-y-1 text-sm text-neutral-700">
            {why.map((w) => <li key={w} className="flex gap-2"><span className="text-saffron-dark" aria-hidden>✦</span>{w}</li>)}
          </ul>
        )}
        {!p.inStock && <p className="text-sm font-medium text-red-700">Sold out right now</p>}
        <span className="mt-auto pt-3 text-sm font-medium underline underline-offset-4">View product</span>
      </div>
    </Link>
  )
}

export function Ask() {
  useTitle('Ask Sylvie')
  const [params] = useSearchParams()
  const q = (params.get('q') ?? '').trim()
  // Photo search from the header: the shrunk photo comes in navigation state (src/components/Layout.tsx).
  const location = useLocation()
  const photo = q ? undefined : (location.state as { photo?: string } | null)?.photo
  const key = q || photo || ''
  const navigate = useNavigate()
  const { send, setOpen } = useChat()
  const [reply, setReply] = useState<Reply | null>(() => (q ? answered.get(q) ?? null : null))
  const [followUp, setFollowUp] = useState('')
  const asked = useRef<string | null>(null)

  useEffect(() => {
    // Ask once per question (React's dev double-run and a return to the page don't ask again).
    if (!key || asked.current === key) return
    asked.current = key
    const done = q ? answered.get(q) : undefined
    let r = done ?? (photo ? { ...emptyReply(), status: 'Looking at your photo…' } : emptyReply())
    queueMicrotask(() => setReply(r))
    if (done) return
    const onEvent = (e: ChatEvent) => {
      r = applyEvent(r, e)
      if (q && r.done && !r.error) answered.set(q, r)
      setReply(r)
    }
    void send(q || DEFAULT_PHOTO_ASK, 'search', { onEvent, quiet: true, photo })
  }, [key, q, photo, send])

  const ask = (e: FormEvent) => {
    e.preventDefault()
    if (followUp.trim()) navigate(`/ask?q=${encodeURIComponent(followUp.trim())}`)
    setFollowUp('')
  }

  if (!key) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 text-center">
        <h1 className="font-display text-3xl">Ask Sylvie for anything you'd like to buy.</h1>
        <p className="mt-2 text-neutral-600">Turn on "Ask AI" in the search bar and describe it the way you'd say it.</p>
      </div>
    )
  }

  const products = reply?.products ?? []
  const featured = products.filter((p) => p.badges.length > 0)
  const rest = products.filter((p) => p.badges.length === 0)
  const working = !reply || (!reply.done && !reply.error)

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:py-12">
      <p className="text-xs font-semibold uppercase tracking-[0.2em] text-saffron-ink">✦ Sylvie's picks</p>
      {photo ? (
        <div className="mt-3 flex items-end gap-4">
          <img src={photo} alt="Your photo" className="h-28 w-28 rounded-2xl object-cover sm:h-36 sm:w-36" />
          <h1 className="font-display text-3xl leading-tight sm:text-5xl">Things like this</h1>
        </div>
      ) : (
        <h1 className="mt-2 font-display text-3xl leading-tight sm:text-5xl">“{q}”</h1>
      )}

      <div className="mt-6 flex gap-3 rounded-2xl bg-mist p-4 sm:p-5" aria-live="polite">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-saffron font-display text-lg" aria-hidden>S</span>
        <div className="min-w-0 flex-1 text-[15px] leading-relaxed">
          {reply?.text && <ReplyText text={reply.text} />}
          {working && (
            <p className="flex items-center gap-2 text-neutral-500">
              <span className="flex gap-0.5" aria-hidden>
                {[0, 1, 2].map((i) => <span key={i} className="h-1.5 w-1.5 animate-bounce rounded-full bg-neutral-400" style={{ animationDelay: `${i * 120}ms` }} />)}
              </span>
              {reply?.status ?? 'Thinking…'}
            </p>
          )}
          {reply?.error && <p className="text-red-800" role="alert">{reply.error}</p>}
        </div>
      </div>

      {working && !products.length && (
        <div className="mt-8 grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 lg:grid-cols-4">
          {Array.from({ length: 4 }, (_, i) => <CardSkeleton key={i} />)}
        </div>
      )}

      {featured.length > 0 && (
        <div className={`mt-8 grid gap-4 ${featured.length > 1 ? 'lg:grid-cols-2' : ''}`}>
          {featured.map((p) => <Feature key={p.id} p={p} />)}
        </div>
      )}

      {rest.length > 0 && (
        <section className="mt-10">
          <h2 className="font-display text-2xl">{featured.length ? 'Also worth a look' : 'What she found'}</h2>
          <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 lg:grid-cols-4">
            {rest.map((p) => (
              <div key={p.id}>
                <ProductCard p={p} />
                {p.why.filter((w) => !w.includes('★')).length > 0 && (
                  <p className="mt-1 text-xs text-neutral-500">{p.why.filter((w) => !w.includes('★')).slice(0, 2).join(' · ')}</p>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {!working && (
        <div className="mt-12 flex flex-col gap-3 border-t border-neutral-200 pt-8 sm:flex-row sm:items-center">
          <form onSubmit={ask} className="relative flex-1">
            <label htmlFor="ask-again" className="sr-only">Ask Sylvie something else</label>
            <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-saffron-dark" aria-hidden>✦</span>
            <input
              id="ask-again" value={followUp} onChange={(e) => setFollowUp(e.target.value)} maxLength={300}
              placeholder="Not quite? Describe it differently…"
              className="h-12 w-full rounded-full border border-neutral-300 bg-mist pl-10 pr-24 text-sm outline-none focus:border-ink focus:bg-paper"
            />
            <button type="submit" disabled={!followUp.trim()} className="absolute right-1.5 top-1.5 h-9 rounded-full bg-ink px-4 text-sm font-medium text-paper disabled:opacity-40">Ask</button>
          </form>
          <button onClick={() => setOpen(true)} className="h-12 rounded-full border border-neutral-300 px-5 text-sm font-medium hover:border-ink">Continue in chat</button>
          {q && <Link to={`/shop?q=${encodeURIComponent(q)}`} className="text-center text-sm text-neutral-600 underline underline-offset-4">Plain search instead</Link>}
        </div>
      )}
    </div>
  )
}
