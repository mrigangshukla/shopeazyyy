// A voice call with Sylvie using the browser's own speech APIs (Chrome and Edge): speech
// recognition turns the customer's words into text, Sylvie answers through the normal chat
// (channel 'voice'), and speech synthesis reads her reply sentence by sentence. Each model step's
// text is held until that step ends: if it turns into a tool call it was the model thinking aloud,
// and spoken words can't be taken back. During the lookup she says a short "one sec" instead.
import { useCallback, useEffect, useReducer, useRef, useState } from 'react'
import type { ChatEvent } from '../../shared/chat.ts'
import { useChat } from '../chat/context.ts'
import { callReducer, fillerFor, initialCall, speakable, takeSentences, type CallState } from './call.ts'

// Minimal typing for the (prefixed) Web Speech recognition API.
interface RecognitionResult { isFinal: boolean; 0: { transcript: string } }
interface RecognitionEvent { resultIndex: number; results: ArrayLike<RecognitionResult> }
interface Recognition {
  lang: string; interimResults: boolean; continuous: boolean; maxAlternatives: number
  /** On-device recognition (newer Chromium): the audio never leaves the computer. */
  processLocally?: boolean
  onresult: ((e: RecognitionEvent) => void) | null
  onerror: ((e: { error: string }) => void) | null
  onend: (() => void) | null
  start(): void; stop(): void; abort(): void
}
type Availability = 'unavailable' | 'downloadable' | 'downloading' | 'available'
interface LocalOptions { langs: string[]; processLocally: true }
type RecognitionCtor = (new () => Recognition) & {
  available?: (o: LocalOptions) => Promise<Availability>
  install?: (o: LocalOptions) => Promise<boolean>
}
const LANG = 'en-IN'
const LOCAL: LocalOptions = { langs: [LANG], processLocally: true }

/** Whether this browser can recognise speech on the device (and whether a download is needed first). */
async function localAvailability(): Promise<Availability> {
  const R = recognitionCtor()
  try {
    return (await R?.available?.(LOCAL)) ?? 'unavailable'
  } catch {
    return 'unavailable'
  }
}

function recognitionCtor(): RecognitionCtor | null {
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor }
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null
}

/** Voice calls need speech recognition and speech synthesis (Chrome or Edge on desktop and Android). */
export const voiceSupported = () => typeof window !== 'undefined' && recognitionCtor() !== null && 'speechSynthesis' in window

/** An Indian English voice if the browser has one, else a British/other English one. */
function pickVoice(): SpeechSynthesisVoice | null {
  const voices = window.speechSynthesis.getVoices()
  const score = (v: SpeechSynthesisVoice) =>
    (v.lang === 'en-IN' ? 100 : v.lang.startsWith('en-GB') ? 40 : v.lang.startsWith('en') ? 20 : 0) +
    (/female|neerja|heera|swara|zira|sonia|google/i.test(v.name) ? 10 : 0) + (v.localService ? 0 : 2)
  return voices.filter((v) => score(v) >= 20).sort((a, b) => score(b) - score(a))[0] ?? null
}

const NO_SPEECH_SERVICE = "This browser can't reach a speech recognition service (Brave blocks Google's). Use Chrome or Edge, or type instead."
const MIC_BLOCKED = 'Your microphone is blocked. Click the lock or mic icon in the address bar, allow the microphone, then tap the mic button.'

export interface VoiceCall {
  state: CallState
  start: () => void
  end: () => void
  interrupt: () => void
  setMuted: (muted: boolean) => void
  /** Sends typed text as if it was spoken ("Type instead"). */
  say: (text: string) => void
  /** Online recognition failed but an on-device speech pack can be downloaded. */
  speechPack: 'offer' | 'downloading' | null
  installSpeechPack: () => void
}

export function useVoiceCall(): VoiceCall {
  const { send } = useChat()
  const [state, dispatch] = useReducer(callReducer, initialCall)
  const stateRef = useRef(state)
  const recognition = useRef<Recognition | null>(null)
  const buffer = useRef('')
  /** Bumped for every new utterance or interruption, so late events of an old reply are ignored. */
  const turn = useRef(0)
  const voice = useRef<SpeechSynthesisVoice | null>(null)
  /** The latest listen(), so a finished listening round can start the next one. */
  const relisten = useRef<() => void>(() => {})
  /** Recognise on the device instead of sending audio to the browser maker's service. */
  const local = useRef(false)
  const [speechPack, setSpeechPack] = useState<'offer' | 'downloading' | null>(null)

  useEffect(() => {
    stateRef.current = state
  }, [state])

  useEffect(() => {
    if (!('speechSynthesis' in window)) return
    const load = () => { voice.current = pickVoice() }
    load()
    window.speechSynthesis.addEventListener('voiceschanged', load)
    return () => window.speechSynthesis.removeEventListener('voiceschanged', load)
  }, [])

  const speak = useCallback((raw: string, forTurn: number) => {
    const text = speakable(raw)
    if (!text || stateRef.current.silenced || forTurn !== turn.current) return
    const u = new SpeechSynthesisUtterance(text)
    u.lang = voice.current?.lang ?? 'en-IN'
    if (voice.current) u.voice = voice.current
    u.rate = 1.02
    const finished = () => { if (forTurn === turn.current) dispatch({ type: 'spoken' }) }
    u.onend = finished
    u.onerror = finished
    dispatch({ type: 'queued' })
    window.speechSynthesis.speak(u)
  }, [])

  const stopListening = useCallback(() => {
    const r = recognition.current
    recognition.current = null
    if (r) {
      r.onend = null
      r.onresult = null
      r.onerror = null
      r.abort()
    }
  }, [])

  const say = useCallback((raw: string) => {
    const text = raw.trim()
    if (!text || stateRef.current.phase === 'ended') return
    stopListening()
    window.speechSynthesis.cancel()
    const myTurn = ++turn.current
    buffer.current = ''
    let filled = false
    dispatch({ type: 'heard' })
    const onEvent = (e: ChatEvent) => {
      if (myTurn !== turn.current) return
      if (e.type === 'text') {
        buffer.current += e.delta
      } else if (e.type === 'reset') {
        buffer.current = ''
      } else if (e.type === 'tool') {
        buffer.current = ''
        if (!filled) speak(fillerFor(e.name), myTurn)
        filled = true
      } else if (e.type === 'done') {
        const { sentences, rest } = takeSentences(`${buffer.current}
`)
        for (const s of [...sentences, rest]) speak(s, myTurn)
        buffer.current = ''
        dispatch({ type: 'replyDone' })
      } else if (e.type === 'error') {
        speak('Sorry, something went wrong on my side. Could you say that again?', myTurn)
        dispatch({ type: 'error', message: e.message })
        dispatch({ type: 'replyDone' })
      }
    }
    void send(text, 'voice', { onEvent })
  }, [send, speak, stopListening])

  const listen = useCallback(() => {
    const Ctor = recognitionCtor()
    if (!Ctor || recognition.current) return
    const r = new Ctor()
    r.lang = LANG
    if (local.current) r.processLocally = true
    r.interimResults = true
    r.continuous = false
    r.maxAlternatives = 1
    let finalText = ''
    r.onresult = (e) => {
      let interim = ''
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i]
        if (res.isFinal) finalText += res[0].transcript
        else interim += res[0].transcript
      }
      dispatch({ type: 'interim', text: (finalText + interim).trim() })
      // One utterance per round: once its final words are in, end the round now rather than
      // waiting for the browser to notice the silence.
      if (finalText.trim() && !interim) r.stop()
    }
    r.onerror = (e) => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
        dispatch({ type: 'error', message: MIC_BLOCKED })
        dispatch({ type: 'mute', muted: true })
      } else if (e.error === 'network' || e.error === 'language-not-supported') {
        // The online service is unreachable (Brave, firewalls): stop retrying, try on-device recognition.
        dispatch({ type: 'mute', muted: true })
        if (local.current) {
          dispatch({ type: 'error', message: NO_SPEECH_SERVICE })
          return
        }
        void localAvailability().then((a) => {
          if (a === 'available' && !local.current) {
            local.current = true
            dispatch({ type: 'mute', muted: false })
          } else if (a === 'downloadable' || a === 'downloading') {
            setSpeechPack('offer')
          } else {
            dispatch({ type: 'error', message: NO_SPEECH_SERVICE })
          }
        })
      }
      // 'no-speech' and 'aborted' just end this round; onend starts the next one.
    }
    r.onend = () => {
      recognition.current = null
      if (finalText.trim()) say(finalText)
      else if (stateRef.current.phase === 'listening' && !stateRef.current.muted) setTimeout(() => relisten.current(), 250)
    }
    recognition.current = r
    try {
      r.start()
    } catch {
      recognition.current = null
    }
  }, [say])

  useEffect(() => {
    relisten.current = listen
  }, [listen])

  // The microphone is on only while listening (never while Sylvie talks, so she doesn't hear herself).
  useEffect(() => {
    if (state.phase === 'listening' && !state.muted) listen()
    else stopListening()
  }, [state.phase, state.muted, listen, stopListening])

  const start = useCallback(() => {
    turn.current++
    window.speechSynthesis.cancel()
    dispatch({ type: 'start' })
    void localAvailability().then((a) => {
      local.current = a === 'available'
      dispatch({ type: 'ready' })
    })
  }, [])

  const end = useCallback(() => {
    turn.current++
    stopListening()
    window.speechSynthesis.cancel()
    dispatch({ type: 'end' })
  }, [stopListening])

  const interrupt = useCallback(() => {
    if (stateRef.current.phase !== 'speaking') return
    turn.current++
    window.speechSynthesis.cancel()
    dispatch({ type: 'interrupt' })
  }, [])

  const setMuted = useCallback((muted: boolean) => dispatch({ type: 'mute', muted }), [])

  // Needs the click as its user gesture, so it's called straight from the button.
  const installSpeechPack = useCallback(() => {
    const R = recognitionCtor()
    if (!R?.install) return
    setSpeechPack('downloading')
    R.install(LOCAL).then(
      (ok) => {
        setSpeechPack(null)
        if (ok) {
          local.current = true
          dispatch({ type: 'ready' })
          dispatch({ type: 'mute', muted: false })
        } else dispatch({ type: 'error', message: NO_SPEECH_SERVICE })
      },
      () => {
        setSpeechPack(null)
        dispatch({ type: 'error', message: NO_SPEECH_SERVICE })
      },
    )
  }, [])

  // Hang up if the call view goes away.
  useEffect(() => () => {
    turn.current++
    recognition.current?.abort()
    if ('speechSynthesis' in window) window.speechSynthesis.cancel()
  }, [])

  return { state, start, end, interrupt, setMuted, say, speechPack, installSpeechPack }
}
