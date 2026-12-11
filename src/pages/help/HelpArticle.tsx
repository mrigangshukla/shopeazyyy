// One Help Center article, rendered from the small markdown subset in shared/help.ts (no HTML from
// the file is ever rendered, and only links inside the site become links).
import { Link, useParams } from 'react-router'
import { HELP_ARTICLES } from '../../../shared/help.gen.ts'
import { searchHelp, toBlocks, toInline } from '../../../shared/help.ts'
import { AskSylvie } from '../../chat/AskSylvie.tsx'
import { useTitle } from '../../lib/title.ts'
import { NotFound } from '../NotFound.tsx'

function Text({ text }: { text: string }) {
  return (
    <>
      {toInline(text).map((s, i) =>
        s.type === 'bold' ? <strong key={i} className="font-semibold">{s.text}</strong>
          : s.type === 'link' ? <Link key={i} to={s.href} className="underline underline-offset-4 hover:text-saffron-ink">{s.text}</Link>
            : <span key={i}>{s.text}</span>,
      )}
    </>
  )
}

export function HelpArticle() {
  const { slug } = useParams()
  const a = HELP_ARTICLES.find((x) => x.slug === slug)
  useTitle(a ? `${a.title} · Help` : 'Help')
  if (!a) return <NotFound />
  const related = searchHelp(`${a.title} ${a.keywords.join(' ')}`, HELP_ARTICLES.filter((x) => x.slug !== a.slug), 3)

  return (
    <div className="mx-auto max-w-3xl px-4 py-8 sm:py-12">
      <nav aria-label="Breadcrumb" className="text-sm text-neutral-500"><Link to="/help" className="hover:text-ink hover:underline">Help Center</Link> / {a.title}</nav>
      <article className="mt-3">
        <h1 className="font-display text-3xl leading-tight sm:text-5xl">{a.title}</h1>
        <p className="mt-3 text-lg text-neutral-600">{a.summary}</p>
        <div className="mt-6 space-y-4 text-[15px] leading-relaxed">
          {toBlocks(a.body).map((b, i) =>
            b.type === 'h' ? <h2 key={i} className="pt-2 font-display text-2xl">{b.text}</h2>
              : b.type === 'ul' ? <ul key={i} className="list-disc space-y-1.5 pl-5">{b.items.map((it, j) => <li key={j}><Text text={it} /></li>)}</ul>
                : <p key={i}><Text text={b.text} /></p>,
          )}
        </div>
      </article>
      <div className="mt-10 rounded-2xl bg-mist p-5">
        <p className="font-medium">Still stuck?</p>
        <p className="mt-1 text-sm text-neutral-600">Sylvie can look at your own orders and payments, and hand over to our team if needed.</p>
        <AskSylvie text={`About ${a.title.toLowerCase()}: `} label="Ask Sylvie" />
      </div>
      {related.length > 0 && (
        <section className="mt-10">
          <h2 className="font-display text-xl">Related</h2>
          <ul className="mt-2 space-y-1">{related.map((h) => <li key={h.article.slug}><Link to={`/help/${h.article.slug}`} className="underline underline-offset-4">{h.article.title}</Link></li>)}</ul>
        </section>
      )}
    </div>
  )
}
