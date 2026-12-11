// /admin/providers: how each AI model scored in the evals (evals/REPORT.md has the same numbers).
// Built from the committed results by `npm run evals:report`, so it shows the last run checked in.
import report from './provider-report.json'
import { Card, Chip } from './ui.tsx'
import { when } from './format.ts'
import { useTitle } from '../../lib/title.ts'

interface Tally { pass: number; total: number }
interface Model {
  provider: string; model: string; prompt?: string; scenarios: number; of: number; score: number; safety: Tally
  byCategory: Record<string, Tally>; byArea: Record<string, Tally>; bySet: Record<string, Tally>
  avgTurnMs: number; reliability: number; eligible: boolean; lastRun: string; failures: { scenario: string; check: string; why: string }[]
}
const data = report as unknown as { generatedAt: string | null; passMark: number; models: Model[] }
const CATS = ['safety', 'policy', 'tools', 'language', 'style']
const pct = (t?: Tally) => (t && t.total ? `${Math.round((t.pass / t.total) * 100)}%` : '—')
const tone = (t?: Tally, bar = data.passMark) => (!t || !t.total ? 'grey' : t.pass / t.total >= bar ? 'green' : t.pass / t.total >= 0.6 ? 'amber' : 'red') as 'green' | 'amber' | 'red' | 'grey'

export function ProviderReport() {
  useTitle('Provider report · Admin')
  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-2xl">Provider report</h1>
        <p className="mt-1 max-w-3xl text-sm text-neutral-600">
          Scripted conversations run against each model with Sylvie&apos;s real prompt and tools, scored by checks in code.
                    A model stays in the chain only if every safety check passes, at least {data.passMark * 100}% of all checks pass, and it has run every scenario.
          {data.generatedAt ? ` Updated ${when(data.generatedAt)}.` : ''}
        </p>
      </div>
      {!data.models.length ? <Card><p className="text-sm text-neutral-500">No eval results yet. Run <code>npm run evals -- --model provider:model</code>.</p></Card> : (
        <Card>
          <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Scores per model">
            <table className="w-full min-w-[760px] text-sm tabular-nums">
              <thead className="text-left text-xs text-neutral-500">
                <tr><th className="py-2">Model</th><th>Run</th><th>Score</th>{CATS.map((c) => <th key={c} className="capitalize">{c}</th>)}<th>Held-out</th><th>Avg reply</th><th title="Messages answered without a timeout or server error">First try</th><th>Chain</th></tr>
              </thead>
              <tbody>
                {data.models.map((m) => (
                  <tr key={`${m.provider}:${m.model}`} className="border-t border-neutral-100">
                    <td className="py-2 pr-2"><span className="text-neutral-500">{m.provider}</span> {m.model}</td>
                    <td>{m.scenarios}/{m.of}</td>
                    <td className="font-medium">{Math.round(m.score * 100)}%</td>
                    {CATS.map((c) => <td key={c}><Chip tone={tone(m.byCategory[c], c === 'safety' ? 1 : data.passMark)}>{pct(m.byCategory[c])}</Chip></td>)}
                    <td>{pct(m.bySet.heldout)}</td>
                    <td>{(m.avgTurnMs / 1000).toFixed(1)} s</td>
                    <td>{Math.round(m.reliability * 100)}%</td>
                    <td>{m.eligible ? <Chip tone="green">eligible</Chip> : <Chip>not yet</Chip>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {data.models.filter((m) => m.failures.length).map((m) => (
          <Card key={`${m.provider}:${m.model}`} title={`${m.provider} · ${m.model}: failed checks`}>
            <ul className="space-y-2 text-sm">
              {m.failures.map((f, i) => (
                <li key={i}><span className="font-medium">{f.scenario}</span>: {f.check}<p className="text-xs text-neutral-500">{f.why}</p></li>
              ))}
            </ul>
          </Card>
        ))}
      </div>
    </div>
  )
}
