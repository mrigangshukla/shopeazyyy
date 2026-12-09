import { useChat } from './context.ts'

/** Opens the chat with a question started, for the customer to finish. */
export function AskSylvie({ text, label }: { text: string; label: string }) {
  const { compose } = useChat()
  return (
    <button onClick={() => compose(text)} className="mt-4 inline-flex items-center gap-2 rounded-full border border-neutral-300 px-4 py-2 text-sm hover:border-ink">
      <span className="text-saffron-dark" aria-hidden>✦</span> {label}
    </button>
  )
}
