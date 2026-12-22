// The "Ask Sylvie" button and chat panel, on every page. Full screen on phones, a panel on desktop.
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { Link } from 'react-router'
import { ASKS_FOR_PERSON } from '../../shared/live.ts'
import { winners } from '../../shared/compare.ts'
import { MAX_MESSAGE_CHARS } from '../../shared/chat.ts'
import { sized } from '../../shared/images.ts'
import { useAuth } from '../auth/context.ts'
import { Price, Stars } from '../components/shop.tsx'
import { CallView } from '../voice/CallView.tsx'
import type { Opener } from '../../shared/opener.ts'
import { useApi } from '../lib/useApi.ts'
import { splitPhoto } from '../../shared/photo.ts'
import { PhotoButton } from '../components/PhotoButton.tsx'
import { useChat, type Bubble } from './context.ts'
import { BADGE_TEXT, blocks, type ChatCompare, type ChatProduct } from './stream.ts'

const NOTICE_KEY = 'sylvie.notice-seen'
const STARTERS = ['Where is my order?', 'Find a gift under ₹1,000', 'I want to return something', 'Achhe wireless earbuds dikhao']

/** Sylvie's text with paragraphs, lists and bold (no HTML from the model is ever rendered). */
export function ReplyText({ text }: { text: string }) {
  return (
    <>
      {blocks(text).map((b, i) =>
        b.kind === 'p' ? (
          <p key={i} className="mt-1.5 first:mt-0">
            {b.spans.map((s, j) => (s.bold ? <strong key={j} className="font-semibold">{s.text}</strong> : <span key={j}>{s.text}</span>))}
          </p>
        ) : (
          <ul key={i} className="mt-1.5 list-disc space-y-0.5 pl-5 first:mt-0">
            {b.items.map((it, j) => (
              <li key={j}>{it.map((s, k) => (s.bold ? <strong key={k} className="font-semibold">{s.text}</strong> : <span key={k}>{s.text}</span>))}</li>
            ))}
          </ul>
        ),
      )}
    </>
  )
}

function ProductCard({ p, onOpen }: { p: ChatProduct; onOpen: () => void }) {
  // The stars already show the rating, so leave it out of the reasons.
  const why = p.why.filter((w) => !w.includes('★'))
  return (
    <Link to={`/p/${p.slug}`} onClick={onOpen} className="flex gap-3 rounded-xl border border-neutral-200 bg-paper p-2.5 text-left hover:border-ink">
      <img src={sized(p.image, 160)} alt="" className="h-20 w-16 shrink-0 rounded-lg bg-mist object-cover" loading="lazy" />
      <span className="min-w-0 flex-1">
        {p.badges.length > 0 && (
          <span className="mb-1 flex flex-wrap gap-1">
            {p.badges.map((b) => (
              <span key={b} className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${b === 'best_pick' ? 'bg-saffron text-ink' : 'bg-ink text-paper'}`}>{BADGE_TEXT[b]}</span>
            ))}
          </span>
        )}
        <span className="line-clamp-2 text-sm font-medium leading-snug">{p.name}</span>
        <span className="mt-0.5 block text-sm"><Price price={p.price} mrp={p.mrp} /></span>
        {p.reviewCount > 0 && (
          <span className="mt-0.5 flex items-center gap-1 text-xs text-neutral-500"><Stars rating={p.rating} size={11} /> {p.reviewCount}</span>
        )}
        {why.length > 0 && <span className="mt-1 block text-xs text-neutral-600">{why.slice(0, 3).join(' · ')}</span>}
        {!p.inStock && <span className="mt-1 block text-xs font-medium text-red-700">Sold out</span>}
      </span>
    </Link>
  )
}

function CompareCard({ items, onOpen }: { items: ChatCompare; onOpen: () => void }) {
  const w = winners(items)
  const tag = (id: string) => [w.price === id && 'Lowest price', w.rating === id && 'Top rated', w.reviews === id && 'Most reviewed'].filter(Boolean).join(' · ')
  return (
    <div className="rounded-xl border border-neutral-200 bg-paper p-2.5">
      <p className="px-1 text-xs font-medium text-neutral-500">Side by side</p>
      <ul className="mt-1 divide-y divide-neutral-100">
        {items.map((p) => (
          <li key={p.id} className="flex items-center gap-2.5 py-2">
            <img src={sized(p.image, 120)} alt="" className="h-12 w-10 shrink-0 rounded-md bg-mist object-cover" loading="lazy" />
            <span className="min-w-0 flex-1">
              <Link to={`/p/${p.slug}`} onClick={onOpen} className="line-clamp-1 text-sm font-medium hover:underline">{p.name}</Link>
              <span className="flex flex-wrap items-center gap-x-2 text-xs text-neutral-600">
                <Price price={p.price} mrp={p.mrp} />
                {p.reviewCount > 0 && <span className="flex items-center gap-1"><Stars rating={p.rating} size={10} /> {p.reviewCount}</span>}
                {p.fit && <span>{p.fit}</span>}
              </span>
              {tag(p.id) && <span className="mt-0.5 block text-[11px] font-semibold text-saffron-ink">{tag(p.id)}</span>}
            </span>
          </li>
        ))}
      </ul>
      <Link to={`/compare?ids=${items.map((p) => p.id).join(',')}`} onClick={onOpen} className="mt-1 block px-1 text-sm font-medium underline">See the full comparison</Link>
    </div>
  )
}

function Message({ b, last, busy, signedIn, onAnswer, onOpenProduct }: { b: Bubble; last: boolean; busy: boolean; signedIn: boolean; onAnswer: (yes: boolean) => void; onOpenProduct: () => void }) {
  if (b.role === 'customer') {
    // A restored message keeps only what the photo showed ("[Photo: …]"), never the photo.
    const { photo, text } = splitPhoto(b.text)
    return (
      <div data-role="customer" className="ml-auto flex w-fit max-w-[85%] flex-col items-end gap-1">
        {b.photo && <img src={b.photo} alt="Your photo" className="max-h-40 rounded-2xl rounded-br-md object-cover" />}
        {!b.photo && photo !== null && <p className="text-xs text-neutral-500">📷 Photo (not kept): {photo}</p>}
        <div className="whitespace-pre-wrap rounded-2xl rounded-br-md bg-ink px-3.5 py-2 text-sm text-paper">{text}</div>
      </div>
    )
  }
  const r = b.reply
  return (
    <div className="max-w-[92%] space-y-2">
      {b.role === 'admin' && <p className="text-xs font-medium text-neutral-500">ShopEazyyy team</p>}
      {(b.text || r?.status) && (
        <div className="rounded-2xl rounded-bl-md bg-mist px-3.5 py-2 text-sm leading-relaxed">
          {b.text && <ReplyText text={b.text} />}
          {r?.status && (
            <p className={`flex items-center gap-2 text-neutral-500 ${b.text ? 'mt-1.5' : ''}`} aria-live="polite">
              <span className="flex gap-0.5" aria-hidden>
                {[0, 1, 2].map((i) => <span key={i} className="h-1.5 w-1.5 animate-bounce rounded-full bg-neutral-400" style={{ animationDelay: `${i * 120}ms` }} />)}
              </span>
              {r.status}
            </p>
          )}
        </div>
      )}
      {r?.error && <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-800" role="alert">{r.error}</p>}
      {r && r.products.length > 0 && (
        <div className="space-y-2">
          {r.products.map((p) => <ProductCard key={p.id} p={p} onOpen={onOpenProduct} />)}
        </div>
      )}
      {r?.compare && <CompareCard items={r.compare} onOpen={onOpenProduct} />}
      {r?.done && r.help.length > 0 && (
        <p className="flex flex-wrap items-center gap-1.5 text-xs text-neutral-500">
          From our Help Center:
          {r.help.map((h) => (
            <Link key={h.slug} to={`/help/${h.slug}`} onClick={onOpenProduct} className="rounded-full border border-neutral-300 px-2.5 py-1 text-ink hover:border-ink">{h.title}</Link>
          ))}
        </p>
      )}
      {r?.resetTicket && (
        <div className="rounded-xl border border-saffron-dark/40 bg-white p-3 text-sm" role="status">
          <p>Ticket <strong>{r.resetTicket.id}</strong>, PIN <strong className="tracking-widest">{r.resetTicket.pin}</strong></p>
          <p className="mt-1 text-xs text-neutral-600">Write these down: the PIN is shown only once. When our team has checked your details, open <Link to="/tickets/lookup" onClick={onOpenProduct} className="underline">your ticket</Link> with them to see your temporary password.</p>
        </div>
      )}
      {r?.ticketId && (
        <p className="text-xs text-neutral-600">
          Ticket <strong>{r.ticketId}</strong>:{' '}
          {signedIn ? <Link to={`/tickets/${r.ticketId}`} onClick={onOpenProduct} className="underline">our team will reply here</Link> : 'our team will look into it.'}
        </p>
      )}
      {r?.action && r.done && last && (
        <div className="flex gap-2">
          <button disabled={busy} onClick={() => onAnswer(true)} className="rounded-full bg-ink px-4 py-1.5 text-sm font-medium text-paper hover:bg-charcoal disabled:opacity-50">Yes, go ahead</button>
          <button disabled={busy} onClick={() => onAnswer(false)} className="rounded-full border border-neutral-300 px-4 py-1.5 text-sm hover:border-ink disabled:opacity-50">No</button>
        </div>
      )}
    </div>
  )
}

export function ChatWidget() {
  const { open, setOpen, bubbles, busy, draft, setDraft, send, newChat, restoring, composed, live, requestHuman } = useChat()
  const { user } = useAuth()
  // Sylvie's first words when something just happened to a signed-in customer (a failed payment…).
  const opener = useApi<{ opener: Opener | null }>(open && user && !restoring && !bubbles.length ? 'chat/opener' : null)
  const [noticeSeen, setNoticeSeen] = useState(() => localStorage.getItem(NOTICE_KEY) === '1')
  const [calling, setCalling] = useState(false)
  // Photo search: the shrunk photo waiting to be sent with the next message.
  const [photo, setPhoto] = useState<string | null>(null)
  const [photoError, setPhotoError] = useState<string | null>(null)
  const list = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    if (!open || calling) return
    // After the frame that fills in a started message ("I need help with order …: "), so the
    // cursor lands after it and the customer's words follow it.
    const id = requestAnimationFrame(() => {
      const el = input.current
      if (!el) return
      el.focus()
      el.setSelectionRange(el.value.length, el.value.length)
    })
    return () => cancelAnimationFrame(id)
  }, [open, calling, composed])

  // Follow the newest reply, but never scroll the customer's latest question off the top:
  // a reply with product cards can be taller than the panel, and its text comes first.
  useEffect(() => {
    const el = list.current
    if (!el) return
    const asked = el.querySelectorAll<HTMLElement>('[data-role="customer"]')
    const lastAsked = asked[asked.length - 1]
    const bottom = el.scrollHeight - el.clientHeight
    el.scrollTop = lastAsked ? Math.min(bottom, lastAsked.offsetTop - 12) : bottom
  }, [bubbles, open, calling])

  useEffect(() => {
    if (!open) return
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape') return
      setCalling(false)
      setOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, setOpen])

  const submit = (e?: FormEvent) => {
    e?.preventDefault()
    if (busy || (!draft.trim() && !photo)) return
    void send(draft, 'chat', photo ? { photo } : {})
    setPhoto(null)
    setPhotoError(null)
  }
  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault()
      submit()
    }
  }
  const dismissNotice = () => {
    localStorage.setItem(NOTICE_KEY, '1')
    setNoticeSeen(true)
  }
  const closeOnPhone = () => { if (window.innerWidth < 640) setOpen(false) }
  // Their latest message asks for a human: offer the button prominently, whatever Sylvie says.
  const wantsPerson = ASKS_FOR_PERSON.test([...bubbles].reverse().find((b) => b.role === 'customer')?.text ?? '')

  // Both sit 5rem up: Netlify's "Powered by Netlify" badge (an iframe it adds) takes the bottom-right corner.
  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        className="fixed bottom-20 right-4 z-40 flex items-center gap-2 rounded-full bg-ink py-3 pl-3 pr-5 text-sm font-medium text-paper shadow-lg ring-1 ring-white/25 hover:bg-charcoal"
      >
        <span className="grid h-7 w-7 place-items-center rounded-full bg-saffron font-display text-base text-ink" aria-hidden>S</span>
        Ask Sylvie
      </button>
    )
  }

  return (
    <section
      role="dialog"
      aria-label="Chat with Sylvie"
      className="fixed inset-0 z-50 flex flex-col bg-paper pb-20 sm:inset-auto sm:bottom-20 sm:right-4 sm:pb-0 sm:h-[min(640px,calc(100vh-6rem))] sm:w-[400px] sm:overflow-hidden sm:rounded-2xl sm:border sm:border-neutral-200 sm:shadow-2xl"
    >
      <header className="flex items-center gap-2 border-b sm:gap-3 border-neutral-200 px-4 py-3">
        <span className="grid h-9 w-9 place-items-center rounded-full bg-saffron font-display text-lg" aria-hidden>S</span>
        <div className="min-w-0 flex-1">
          <h2 className="font-medium leading-tight">Sylvie</h2>
          <p className="truncate text-xs text-neutral-500">{calling ? 'On a call' : live === 'human' ? 'With the ShopEazyyy team' : 'Shopping help and order support'}</p>
        </div>
        {!calling && (
          <>
            <button onClick={newChat} disabled={busy || !bubbles.length} className="whitespace-nowrap rounded-full px-2.5 py-1.5 text-xs text-neutral-600 hover:bg-mist disabled:opacity-40">New chat</button>
            <button onClick={() => setCalling(true)} disabled={busy} className="rounded-full p-2 hover:bg-mist disabled:opacity-40" aria-label="Call Sylvie" title="Call Sylvie">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z" /></svg>
            </button>
          </>
        )}
        <button onClick={() => { setCalling(false); setOpen(false) }} className="rounded-full p-2 hover:bg-mist" aria-label="Close chat">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><path d="M6 6l12 12M18 6L6 18" /></svg>
        </button>
      </header>

      {calling ? <CallView onClose={() => setCalling(false)} /> : <>
      <div ref={list} className="relative flex-1 space-y-3 overflow-y-auto px-4 py-4" aria-live="polite">
        {!noticeSeen && (
          <div className="rounded-xl border border-neutral-200 bg-mist/60 p-3 text-xs text-neutral-600">
            Sylvie's replies come from free AI services (Google Gemini, Groq, OpenRouter), which may log what you write. Don't share real personal details.{' '}
            <Link to="/privacy" onClick={closeOnPhone} className="underline">Privacy</Link>
            <button onClick={dismissNotice} className="ml-2 font-medium text-ink underline">Got it</button>
          </div>
        )}
        {restoring && !bubbles.length && <p className="text-center text-sm text-neutral-500">Loading your chat…</p>}
        {!restoring && !bubbles.length && (
          <div className="pt-4">
            <p className="font-display text-2xl">Hi{user?.name ? ` ${user.name.split(' ')[0]}` : ''}! I'm Sylvie.</p>
            <p className="mt-1 text-sm text-neutral-600">I can find products, track or cancel orders, start returns and explain refunds. English or Hinglish, both work.</p>
            {opener.data?.opener && (
              <div className="mt-4 max-w-[92%] space-y-2" data-opener={opener.data.opener.key}>
                <div className="rounded-2xl rounded-bl-md bg-mist px-3.5 py-2 text-sm leading-relaxed">{opener.data.opener.text}</div>
                <button onClick={() => void send(opener.data!.opener!.ask)} className="rounded-full bg-ink px-3 py-1.5 text-left text-sm text-paper hover:bg-charcoal">{opener.data.opener.ask}</button>
              </div>
            )}
            <div className="mt-4 flex flex-wrap gap-2">
              {STARTERS.map((s) => (
                <button key={s} onClick={() => void send(s)} className="rounded-full border border-neutral-300 px-3 py-1.5 text-sm hover:border-ink">{s}</button>
              ))}
            </div>
          </div>
        )}
        {bubbles.map((b, i) => (
          <Message
            key={b.key} b={b} last={i === bubbles.length - 1} busy={busy} signedIn={Boolean(user)} onOpenProduct={closeOnPhone}
            onAnswer={(yes) => void send(yes ? 'Yes, go ahead.' : "No, don't do that.")}
          />
        ))}
      </div>

      {live === 'human' && (
        <p role="status" className="border-t border-neutral-200 bg-saffron/10 px-4 py-2 text-xs text-neutral-700">
          You're chatting with a person from the ShopEazyyy team. Sylvie is paused until they hand back.
        </p>
      )}
      {live === 'waiting' && (
        <p role="status" className="border-t border-neutral-200 bg-mist px-4 py-2 text-xs text-neutral-700">
          Waiting for a team member to join. Sylvie is still here meanwhile.
        </p>
      )}
      {live === 'sylvie' && bubbles.length > 0 && (
        <div className={`border-t border-neutral-200 px-4 py-1.5 ${wantsPerson ? 'flex items-center justify-between gap-2 bg-mist' : 'text-right'}`}>
          {wantsPerson && <span className="text-xs text-neutral-700">Want a person from the team now?</span>}
          <button type="button" onClick={() => void requestHuman()} disabled={busy}
            className={wantsPerson
              ? 'shrink-0 rounded-full bg-ink px-3 py-1.5 text-xs font-medium text-paper hover:bg-charcoal disabled:opacity-40'
              : 'text-xs text-neutral-600 underline underline-offset-2 hover:text-ink disabled:opacity-40'}>
            Talk to a person
          </button>
        </div>
      )}
      {(photo || photoError) && (
        <div className="flex items-center gap-2 border-t border-neutral-200 px-3 pt-3 text-xs text-neutral-600">
          {photo && <>
            <img src={photo} alt="Photo to send" className="h-12 w-12 rounded-lg object-cover" />
            <span className="flex-1">Sylvie will look for things like this. The photo isn't saved.</span>
            <button type="button" onClick={() => setPhoto(null)} className="rounded-full px-2 py-1 underline hover:bg-mist">Remove</button>
          </>}
          {photoError && <span className="text-red-700" role="alert">{photoError}</span>}
        </div>
      )}
      <form onSubmit={submit} className="flex items-end gap-2 border-t border-neutral-200 p-3">
        <PhotoButton onPhoto={(p) => { setPhoto(p); setPhotoError(null); input.current?.focus() }} onError={setPhotoError} disabled={busy || live === 'human'} className="h-10 w-10 shrink-0 text-neutral-600 hover:bg-mist" />
        <label htmlFor="sylvie-input" className="sr-only">Message Sylvie</label>
        <textarea
          id="sylvie-input"
          ref={input}
          rows={1}
          value={draft}
          maxLength={MAX_MESSAGE_CHARS}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder={photo ? 'Add a note, or just send…' : live === 'human' ? 'Message the team…' : 'Message Sylvie…'}
          className="max-h-32 min-h-10 flex-1 resize-none rounded-2xl border border-neutral-300 bg-mist px-3.5 py-2 text-sm outline-none focus:border-ink focus:bg-paper"
        />
        <button type="submit" disabled={busy || (!draft.trim() && !photo)} className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-ink text-paper disabled:opacity-40" aria-label="Send">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><path d="M5 12h14M13 6l6 6-6 6" /></svg>
        </button>
      </form>
      </>}
    </section>
  )
}
