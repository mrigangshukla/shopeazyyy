// Formatting and class names shared by the /admin pages.

export const when = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '—'

export const outcomeTone = (o: string) => (o === 'ok' ? 'green' : o === 'pending' ? 'grey' : 'red') as 'green' | 'grey' | 'red'

export const btn = 'rounded-full border border-neutral-300 bg-white px-4 py-1.5 text-sm hover:border-ink disabled:opacity-40'
export const btnDark = 'rounded-full bg-ink px-4 py-1.5 text-sm font-medium text-white disabled:opacity-40'
