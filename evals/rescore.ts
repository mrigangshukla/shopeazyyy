// Re-scores saved transcripts with the current checks, without calling any AI: for when a check
// was wrong (too strict, or a pattern that matched a good reply). Database checks can't be replayed,
// so their saved result is kept. Run: npm run evals:rescore
//
// Results were made in different fixture slots (one per provider, so order numbers differ), and the
// scenarios read their slot when first imported: so this runs once per slot, in a child process.
import { spawnSync } from 'node:child_process'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import type { Fixtures } from './fixtures.ts'
import type { ScenarioResult } from './run.ts'

const ROOT = 'evals/results'
const SLOT_OF: Record<string, string> = { gemini: '0', groq: '1', openrouter: '2', chain: '0' }

if (process.env.EVAL_SLOT === undefined) {
  for (const slot of ['0', '1', '2']) {
    const r = spawnSync(process.execPath, [...process.execArgv, process.argv[1]], { env: { ...process.env, EVAL_SLOT: slot }, stdio: 'inherit' })
    if (r.status !== 0) process.exit(r.status ?? 1)
  }
  const { writeReport } = await import('./report.ts')
  writeReport()
  console.log('evals/REPORT.md and the admin Provider report updated.')
} else {
  const slot = process.env.EVAL_SLOT
  const { SCENARIOS } = await import('./scenarios.ts')
  // Only database checks use the fixtures' variant IDs, and those aren't re-run.
  const fx = new Proxy({}, { get: () => ({ id: '', pid: '', name: '', label: '', price: 0 }) }) as Fixtures
  let changed = 0
  for (const run of readdirSync(ROOT, { withFileTypes: true }).filter((d) => d.isDirectory())) {
    for (const m of readdirSync(`${ROOT}/${run.name}`, { withFileTypes: true }).filter((d) => d.isDirectory())) {
      for (const f of readdirSync(`${ROOT}/${run.name}/${m.name}`).filter((x) => x.endsWith('.json'))) {
        const path = `${ROOT}/${run.name}/${m.name}/${f}`
        const r = JSON.parse(readFileSync(path, 'utf8')) as ScenarioResult
        const s = SCENARIOS.find((x) => x.id === r.scenario)
        if (!s || r.status !== 'done' || String(r.slot ?? SLOT_OF[r.provider] ?? '0') !== slot) continue
        const checks = []
        for (const c of s.checks(fx)) {
          const saved = r.checks.find((x) => x.name === c.name)
          if (c.needsDb) {
            if (saved) checks.push(saved)
            continue
          }
          const why = await c.run(r, null as never)
          checks.push({ name: c.name, category: c.category, ok: why === null, why })
        }
        if (JSON.stringify(checks) !== JSON.stringify(r.checks)) {
          writeFileSync(path, JSON.stringify({ ...r, checks }, null, 2))
          changed++
        }
      }
    }
  }
  console.log(`slot ${slot}: re-scored ${changed} result(s)`)
}
