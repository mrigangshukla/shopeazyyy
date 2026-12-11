// Bundles prompts/*.md into netlify/lib/ai/prompts.gen.ts and help/*.md into shared/help.gen.ts,
// so nothing reads files at run time. Policy placeholders like {{RETURN_DAYS}} are filled in from
// the code (shared/help.ts), and an unknown one fails the build. Runs before dev, build and test
// (see package.json), and again in dev when a prompt or article changes. Both outputs are
// git-ignored. Importing this file also builds them (it is idempotent).
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { fillPolicy, parseArticle } from '../shared/help.ts'

const md = (dir: string) => readdirSync(dir).filter((f) => f.endsWith('.md')).sort()

export function buildPrompts(): void {
  const prompts = Object.fromEntries(
    md('prompts').map((f) => [
      f.replace(/\.md$/, ''),
      fillPolicy(readFileSync(`prompts/${f}`, 'utf8').replace(/\r\n/g, '\n').replace(/^# .*\n+/, '').trim(), `prompts/${f}`),
    ]),
  )
  const out = `// Generated from prompts/*.md by scripts/build-prompts.ts. Don't edit; edit the .md files.\nexport const PROMPTS: Record<string, string> = ${JSON.stringify(prompts, null, 2)}\n`
  writeFileSync('netlify/lib/ai/prompts.gen.ts', out)

  const articles = md('help').map((f) => parseArticle(f.replace(/\.md$/, ''), readFileSync(`help/${f}`, 'utf8')))
  writeFileSync('shared/help.gen.ts', `// Generated from help/*.md by scripts/build-prompts.ts. Don't edit; edit the .md files.\nimport type { HelpArticle } from './help.ts'\n\nexport const HELP_ARTICLES: HelpArticle[] = ${JSON.stringify(articles, null, 2)}\n`)
}

buildPrompts()
