// Help Center: the articles in help/*.md (bundled into shared/help.gen.ts), grouped, with a search
// box that uses the same keyword search as Sylvie's search_help tool.
import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { HELP_ARTICLES } from '../../../shared/help.gen.ts'
import { searchHelp, type HelpArticle } from '../../../shared/help.ts'
import { AskSylvie } from '../../chat/AskSylvie.tsx'
import { useTitle } from '../../lib/title.ts'

const GROUPS: { title: string; slugs: string[] }[] = [
  { title: 'Orders', slugs: ['delivery', 'cancellations', 'returns', 'exchanges', 'refunds'] },
  { title: 'Paying', slugs: ['payments-and-wallet', 'failed-payments'] },
  { title: 'Shopping with Sylvie', slugs: ['sylvie', 'voice', 'wishlist'] },
  { title: 'Your account', slugs: ['account', 'privacy', 'selling'] },
]
const bySlug = new Map(HELP_ARTICLES.map((a) => [a.slug, a]))

function ArticleLink({ a }: { a: HelpArticle }) {
  return (
    <Link to={`/help/${a.slug}`} className="block rounded-xl border border-neutral-200 p-4 hover:border-ink">
      <span className="block font-medium">{a.title}</span>
      <span className="mt-0.5 block text-sm text-neutral-600">{a.summary}</span>
    </Link>
  )
}

export function Help() {
  useTitle('Help Center')
  const [q, setQ] = useState('')
  const hits = useMemo(() => (q.trim().length > 1 ? searchHelp(q, HELP_ARTICLES, 5) : null), [q])
  // An article missing from GROUPS still shows, under "More".
  const grouped = new Set(GROUPS.flatMap((g) => g.slugs))
  const more = HELP_ARTICLES.filter((a) => !grouped.has(a.slug))

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:py-12">
      <h1 className="font-display text-3xl sm:text-5xl">Help Center</h1>
      <p className="mt-2 text-neutral-600">Quick answers about orders, refunds, your account and more.</p>
      <div className="relative mt-6">
        <label htmlFor="help-search" className="sr-only">Search the Help Center</label>
        <input
          id="help-search" type="search" value={q} onChange={(e) => setQ(e.target.value)} maxLength={200}
          placeholder="e.g. when will I get my refund?"
          className="h-12 w-full rounded-full border border-neutral-300 bg-mist px-5 text-sm outline-none focus:border-ink focus:bg-paper"
        />
      </div>

      {hits ? (
        <section className="mt-6" aria-live="polite">
          {hits.length ? (
            <div className="grid gap-3">{hits.map((h) => <ArticleLink key={h.article.slug} a={h.article} />)}</div>
          ) : (
            <div className="rounded-2xl bg-mist p-6">
              <p className="font-medium">No article matches that.</p>
              <p className="mt-1 text-sm text-neutral-600">Sylvie can probably help, and she'll pass it to our team if she can't.</p>
              <AskSylvie text={q} label="Ask Sylvie instead" />
            </div>
          )}
        </section>
      ) : (
        <div className="mt-8 space-y-8">
          {[...GROUPS, ...(more.length ? [{ title: 'More', slugs: more.map((a) => a.slug) }] : [])].map((g) => (
            <section key={g.title}>
              <h2 className="font-display text-2xl">{g.title}</h2>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                {g.slugs.map((s) => bySlug.get(s)).filter((a): a is HelpArticle => Boolean(a)).map((a) => <ArticleLink key={a.slug} a={a} />)}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  )
}
