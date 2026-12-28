import { useRef, type KeyboardEvent, type ReactNode } from 'react'

export interface Tab<T extends string> { id: T; label: ReactNode; content: ReactNode }

/** Tabs with the usual keys (arrows, Home, End). Every panel stays mounted, so a half-written review isn't lost. */
export function Tabs<T extends string>({ label, tabs, value, onChange }: { label: string; tabs: Tab<T>[]; value: T; onChange: (id: T) => void }) {
  const list = useRef<HTMLDivElement>(null)
  const onKey = (e: KeyboardEvent) => {
    const i = tabs.findIndex((t) => t.id === value)
    const next = { ArrowRight: (i + 1) % tabs.length, ArrowLeft: (i - 1 + tabs.length) % tabs.length, Home: 0, End: tabs.length - 1 }[e.key]
    if (next === undefined) return
    e.preventDefault()
    onChange(tabs[next].id)
    list.current?.querySelectorAll<HTMLElement>('[role="tab"]')[next]?.focus()
  }
  return (
    <>
      <div ref={list} role="tablist" aria-label={label} onKeyDown={onKey} className="grid auto-cols-fr grid-flow-col border-b border-neutral-200">
        {tabs.map((t) => {
          const on = t.id === value
          return (
            <button
              key={t.id}
              id={`tab-${t.id}`}
              role="tab"
              aria-selected={on}
              aria-controls={`panel-${t.id}`}
              tabIndex={on ? 0 : -1}
              onClick={() => onChange(t.id)}
              className={`-mb-px border-b-2 px-1 py-4 text-sm sm:text-lg ${on ? 'border-ink font-medium text-ink' : 'border-transparent text-neutral-600 hover:text-ink'}`}
            >
              {t.label}
            </button>
          )
        })}
      </div>
      {tabs.map((t) => (
        <div key={t.id} id={`panel-${t.id}`} role="tabpanel" aria-labelledby={`tab-${t.id}`} hidden={t.id !== value} className="pt-8">
          {t.content}
        </div>
      ))}
    </>
  )
}
