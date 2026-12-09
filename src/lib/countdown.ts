import { useEffect, useState } from 'react'

/** Time left until `until`, ticking every second. */
export function useCountdown(until: string | null | undefined) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [])
  const ms = until ? Math.max(0, new Date(until).getTime() - now) : 0
  const s = Math.floor(ms / 1000)
  return { ms, hours: Math.floor(s / 3600), minutes: Math.floor((s % 3600) / 60), seconds: s % 60 }
}

export const pad = (n: number) => String(n).padStart(2, '0')
