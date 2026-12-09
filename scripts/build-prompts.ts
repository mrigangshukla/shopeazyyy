// Bundles prompts/*.md into netlify/lib/ai/prompts.gen.ts, so functions don't read files at run
// time. Runs before dev, build and test (see package.json), and again in dev when a prompt changes.
// The output is git-ignored. Importing this file also builds them (it is idempotent).
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'

export function buildPrompts(): void {
  const prompts = Object.fromEntries(
    readdirSync('prompts').filter((f) => f.endsWith('.md')).sort()
      .map((f) => [f.replace(/\.md$/, ''), readFileSync(`prompts/${f}`, 'utf8').replace(/\r\n/g, '\n').replace(/^# .*\n+/, '').trim()]),
  )
  const out = `// Generated from prompts/*.md by scripts/build-prompts.ts. Don't edit; edit the .md files.\nexport const PROMPTS: Record<string, string> = ${JSON.stringify(prompts, null, 2)}\n`
  writeFileSync('netlify/lib/ai/prompts.gen.ts', out)
}

buildPrompts()
