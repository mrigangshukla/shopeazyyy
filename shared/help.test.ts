import { describe, expect, it } from 'vitest'
import { HELP_ARTICLES } from './help.gen.ts'
import { fillPolicy, parseArticle, searchHelp, terms, toBlocks, toInline } from './help.ts'

describe('fillPolicy', () => {
  it('fills placeholders from the code and fails on unknown ones', () => {
    expect(fillPolicy('within {{RETURN_DAYS}} days, free over {{FREE_DELIVERY_OVER}}')).toBe('within 7 days, free over ₹499')
    expect(() => fillPolicy('{{RETRUN_DAYS}}', 'help/x.md')).toThrow('help/x.md: unknown placeholder {{RETRUN_DAYS}}')
  })
})

describe('parseArticle', () => {
  it('reads front matter and the body', () => {
    const a = parseArticle('returns', '---\ntitle: Returns\nsummary: Within {{RETURN_DAYS}} days.\nkeywords: Wapas, send back\n---\nBody **here**.\n')
    expect(a).toEqual({ slug: 'returns', title: 'Returns', summary: 'Within 7 days.', keywords: ['wapas', 'send back'], body: 'Body **here**.' })
    expect(() => parseArticle('x', 'no front matter')).toThrow(/front matter/)
  })
})

describe('rendering', () => {
  it('splits the body into headings, paragraphs and lists', () => {
    expect(toBlocks('## How\n- one\n- two\n\nA\nparagraph.')).toEqual([
      { type: 'h', text: 'How' }, { type: 'ul', items: ['one', 'two'] }, { type: 'p', text: 'A paragraph.' },
    ])
  })
  it('keeps bold and links inside the site, and drops outside links to text', () => {
    expect(toInline('See **this** in [My orders](/orders) or [evil](https://x.y).')).toEqual([
      { type: 'text', text: 'See ' }, { type: 'bold', text: 'this' }, { type: 'text', text: ' in ' },
      { type: 'link', text: 'My orders', href: '/orders' }, { type: 'text', text: ' or ' }, { type: 'text', text: 'evil' }, { type: 'text', text: '.' },
    ])
  })
})

describe('searchHelp on the real articles', () => {
  const top = (q: string) => searchHelp(q, HELP_ARTICLES)[0]?.article.slug
  it.each([
    ['how do I return something', 'returns'],
    ['can I change the size of my shirt', 'exchanges'],
    ['when will I get my refund', 'refunds'],
    ['paisa kat gaya but payment failed', 'failed-payments'],
    ['is delivery free', 'delivery'],
    ['cancel my order', 'cancellations'],
    ['can I pay cash on delivery', 'payments-and-wallet'],
    ['I forgot my password', 'account'],
    ['how do I sell my products here', 'selling'],
    ['does the voice call need a microphone', 'voice'],
    ['tell me when it is back in stock', 'wishlist'],
    ['delete my data', 'privacy'],
  ])('"%s" finds %s', (q, slug) => {
    expect(top(q)).toBe(slug)
  })
  it('finds nothing for unrelated words', () => {
    expect(searchHelp('cricket score today', HELP_ARTICLES)).toEqual([])
    expect(terms('the and is')).toEqual([])
  })
})

describe('the articles', () => {
  const slugs = new Set(HELP_ARTICLES.map((a) => a.slug))
  it('link only to articles that exist', () => {
    for (const a of HELP_ARTICLES) {
      for (const m of a.body.matchAll(/\]\(\/help\/([a-z-]+)\)/g)) expect(slugs, `${a.slug} links to ${m[1]}`).toContain(m[1])
    }
  })
  it('have no placeholders left', () => {
    expect(JSON.stringify(HELP_ARTICLES)).not.toContain('{{')
  })
})
