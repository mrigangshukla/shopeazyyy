// The call screen inside the chat panel: Sylvie's avatar and state, live captions of both sides,
// and Mute / End / Type instead. The microphone is used only while the call is open.
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { MAX_MESSAGE_CHARS } from '../../shared/chat.ts'
import { useChat } from '../chat/context.ts'
import type { Phase } from './call.ts'
import { useVoiceCall, voiceSupported } from './useVoiceCall.ts'

const NOTICE_KEY = 'sylvie.voice-notice-seen'

const PHASE_TEXT: Record<Phase, string> = {
  starting: 'Connecting…',
  listening: 'Listening…',
  thinking: 'Thinking…',
  speaking: 'Speaking (tap to interrupt)',
  ended: 'Call ended',
}

function Unsupported({ onBack }: { onBack: () => void }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 px-8 text-center">
      <p className="font-display text-2xl">Calls need Chrome or Edge</p>
      <p className="text-sm text-neutral-600">This browser can't turn speech into text. Open ShopEazyyy in Chrome or Edge to talk to Sylvie, or keep chatting here.</p>
      <button onClick={onBack} className="mt-2 rounded-full bg-ink px-5 py-2 text-sm font-medium text-paper hover:bg-charcoal">Back to chat</button>
    </div>
  )
}

function Avatar({ phase }: { phase: Phase }) {
  const ring = phase === 'speaking' ? 'animate-ping bg-saffron/40' : phase === 'listening' ? 'animate-pulse bg-ink/10' : ''
  return (
    <span className="relative grid h-28 w-28 place-items-center">
      {ring && <span className={`absolute inset-0 rounded-full ${ring}`} aria-hidden />}
      <span className="relative grid h-24 w-24 place-items-center rounded-full bg-saffron font-display text-5xl text-ink" aria-hidden>S</span>
    </span>
  )
}

export function CallView({ onClose }: { onClose: () => void }) {
  const { bubbles, busy } = useChat()
  const call = useVoiceCall()
  const { state } = call
  const [noticeSeen, setNoticeSeen] = useState(() => localStorage.getItem(NOTICE_KEY) === '1')
  const [typing, setTyping] = useState(false)
  const [text, setText] = useState('')
  const started = useRef(false)
  const supported = voiceSupported()

  // Start straight away once the voice notice has been seen (the click that opened the call
  // counts as the user gesture the browser needs for the microphone and the voice).
  useEffect(() => {
    if (supported && noticeSeen && !started.current) {
      started.current = true
      call.start()
    }
  }, [supported, noticeSeen, call])

  if (!supported) return <Unsupported onBack={onClose} />

  if (!noticeSeen) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-4 px-8 text-center">
        <Avatar phase="starting" />
        <p className="font-display text-2xl">Talk to Sylvie</p>
        <p className="text-sm text-neutral-600">
          Your browser turns your voice into text: Chrome and Edge send the audio to Google or Microsoft to do this. Sylvie then answers out loud. Speak in English; Hinglish words are fine.{' '}
          <Link to="/privacy" className="underline">Privacy</Link>
        </p>
        <button
          onClick={() => { localStorage.setItem(NOTICE_KEY, '1'); setNoticeSeen(true) }}
          className="rounded-full bg-ink px-6 py-2.5 text-sm font-medium text-paper hover:bg-charcoal"
        >
          Start call
        </button>
        <button onClick={onClose} className="text-sm text-neutral-600 underline">Back to chat</button>
      </div>
    )
  }

  const end = () => {
    call.end()
    onClose()
  }
  const lastCustomer = [...bubbles].reverse().find((b) => b.role === 'customer')
  const last = bubbles[bubbles.length - 1]
  const lastSylvie = last && last.role !== 'customer' ? last : null
  const pending = lastSylvie?.reply?.action && lastSylvie.reply.done && !busy
  const youSay = state.phase === 'listening' && state.interim ? state.interim : lastCustomer?.text
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!text.trim() || busy) return
    call.say(text)
    setText('')
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Tapping anywhere here stops her talking; the Stop button does the same for keyboards. */}
      <div onClick={call.interrupt} className={`flex flex-1 flex-col items-center gap-3 overflow-y-auto px-6 pt-8 text-center ${state.phase === 'speaking' ? 'cursor-pointer' : ''}`}>
        <Avatar phase={state.phase} />
        <p className="text-sm font-medium text-neutral-600" aria-live="polite">{state.muted ? 'Muted' : PHASE_TEXT[state.phase]}</p>
        {state.phase === 'speaking' && (
          <button type="button" onClick={(e) => { e.stopPropagation(); call.interrupt() }} className="rounded-full border border-neutral-300 px-3 py-1 text-xs hover:border-ink">
            Stop talking
          </button>
        )}
        <div className="mt-2 w-full space-y-3 text-left text-sm" aria-live="polite">
          {youSay && (
            <p className={state.interim && state.phase === 'listening' ? 'text-neutral-500 italic' : 'text-neutral-700'}>
              <span className="mr-1 text-xs font-semibold uppercase tracking-wide text-neutral-400">You</span> {youSay}
            </p>
          )}
          {lastSylvie && (lastSylvie.text || lastSylvie.reply?.status) && (
            <p className="text-ink">
              <span className="mr-1 text-xs font-semibold uppercase tracking-wide text-saffron-dark">Sylvie</span>{' '}
              {lastSylvie.text || <span className="text-neutral-500">{lastSylvie.reply?.status}</span>}
            </p>
          )}
          {lastSylvie?.reply && lastSylvie.reply.products.length > 0 && (
            <p className="text-xs text-neutral-500">{lastSylvie.reply.products.length} products: you'll see them in the chat after the call.</p>
          )}
        </div>
      </div>

      {state.error && <p className="mx-4 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-800" role="alert">{state.error}</p>}

      {call.speechPack && (
        <div className="mx-4 rounded-xl border border-neutral-200 bg-mist/60 p-3 text-sm">
          <p>This browser can't use online speech recognition (Brave blocks it). Download the English speech pack once and your voice is recognised on this computer, without being sent anywhere.</p>
          <button
            onClick={call.installSpeechPack}
            disabled={call.speechPack === 'downloading'}
            className="mt-2 rounded-full bg-ink px-4 py-1.5 text-sm font-medium text-paper hover:bg-charcoal disabled:opacity-60"
          >
            {call.speechPack === 'downloading' ? 'Downloading…' : 'Download speech pack'}
          </button>
        </div>
      )}

      {pending && (
        <div className="flex justify-center gap-2 px-4 pt-3">
          <button onClick={() => call.say('Yes, go ahead.')} className="rounded-full bg-ink px-4 py-1.5 text-sm font-medium text-paper hover:bg-charcoal">Yes, go ahead</button>
          <button onClick={() => call.say("No, don't do that.")} className="rounded-full border border-neutral-300 px-4 py-1.5 text-sm hover:border-ink">No</button>
        </div>
      )}

      {typing && (
        <form onSubmit={submit} className="flex gap-2 px-4 pt-3">
          <label htmlFor="sylvie-call-input" className="sr-only">Type to Sylvie</label>
          <input
            id="sylvie-call-input" autoFocus value={text} maxLength={MAX_MESSAGE_CHARS} onChange={(e) => setText(e.target.value)}
            placeholder="Type what you'd say…"
            className="h-10 flex-1 rounded-full border border-neutral-300 bg-mist px-4 text-sm outline-none focus:border-ink focus:bg-paper"
          />
          <button type="submit" disabled={busy || !text.trim()} className="rounded-full bg-ink px-4 text-sm font-medium text-paper disabled:opacity-40">Send</button>
        </form>
      )}

      <div className="flex items-center justify-center gap-4 p-5">
        <button
          onClick={() => call.setMuted(!state.muted)}
          aria-pressed={state.muted}
          className={`grid h-12 w-12 place-items-center rounded-full border ${state.muted ? 'border-ink bg-ink text-paper' : 'border-neutral-300 hover:border-ink'}`}
          aria-label={state.muted ? 'Unmute microphone' : 'Mute microphone'}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
            <rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
            {state.muted && <path d="M4 4l16 16" />}
          </svg>
        </button>
        <button onClick={end} className="grid h-14 w-14 place-items-center rounded-full bg-red-600 text-white hover:bg-red-700" aria-label="End call">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" aria-hidden><path d="M12 9c-2.4 0-4.7.5-6.8 1.4-.7.3-1.2 1-1.2 1.8v2.3c0 .8.8 1.4 1.6 1.2l2.9-.8c.6-.2 1-.7 1-1.3v-1.5c1.6-.4 3.4-.4 5 0v1.5c0 .6.4 1.1 1 1.3l2.9.8c.8.2 1.6-.4 1.6-1.2v-2.3c0-.8-.5-1.5-1.2-1.8C16.7 9.5 14.4 9 12 9z" /></svg>
        </button>
        <button
          onClick={() => { setTyping(!typing); if (!typing) call.setMuted(true) }}
          aria-pressed={typing}
          className={`grid h-12 w-12 place-items-center rounded-full border ${typing ? 'border-ink bg-ink text-paper' : 'border-neutral-300 hover:border-ink'}`}
          aria-label="Type instead"
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><rect x="3" y="6" width="18" height="12" rx="2" /><path d="M7 10h.01M11 10h.01M15 10h.01M7 14h10" /></svg>
        </button>
      </div>
    </div>
  )
}
