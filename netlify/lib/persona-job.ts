// Learns from finished chats: every 15 minutes (netlify/functions/persona-update.ts) it reads
// signed-in customers' conversations that have been quiet for 10 minutes, asks a model what it
// learned, and folds that into their persona (shared/persona.ts decides what is kept). It also
// writes the conversation's one-line summary, which Sylvie sees as "Recent conversations".
// Groq goes first so this background work doesn't use the chat's Gemini quota.
import type { NeonQueryFunction } from '@neondatabase/serverless'
import { emptyPersona, mergeLearned, parseLearned, type Learned, type PersonaData } from '../../shared/persona.ts'
import { ProviderError, type CallModel } from './ai/client.ts'
import type { ChainEntry } from './ai/providers.ts'

const INSTRUCTIONS = `You update a shop's notes about one customer after a support or shopping chat with Sylvie, the shop's assistant.
Read the current notes and the chat. Reply with ONLY a JSON object, no other text. Every key is optional: leave a key out unless the chat clearly shows it.
{
  "summary": "one sentence, past tense, what the customer wanted and how it ended (e.g. 'Asked for running shoes under ₹3,000; added Asics Gel to cart.')",
  "topic": "2-5 words",
  "sizes": { "tops": "M", "shoes": "UK 9" },
  "favourite_colors": [], "favourite_categories": [], "favourite_brands": [],
  "style_notes": ["short facts about their taste, e.g. 'prefers cotton kurtas'"],
  "past_issues": ["short, with the outcome, e.g. 'Damaged hair oil bottle: ticket raised'"],
  "frustration_flags": ["only if they were clearly annoyed, e.g. 'late delivery'"],
  "usual_budget": 2000,
  "gifting": true,
  "reply_length": "short" | "detailed",
  "satisfaction": "happy" | "neutral" | "unhappy"
}
Rules: only NEW facts from this chat; don't repeat what the current notes already say. Nothing guessed. Use English for the notes even if the chat is in Hinglish or Hindi. Never note health, religion, caste, politics, sexuality, money troubles, or contact or ID details.`

export interface LearnDeps {
  sql: NeonQueryFunction<false, false>
  call: CallModel
  chain: ChainEntry[]
  /** Only chats quiet for this long (default 10). */
  quietMinutes?: number
  /** At most this many chats per run (default 4: a scheduled function has 30 seconds). */
  limit?: number
  /** Stop starting new chats after this long (default 20 s). */
  budgetMs?: number
}

interface ConvRow { id: string; user_id: string; channel: string; updated_at: string }

/** Groq first, then the rest of the chain in its usual order. */
export const groqFirst = (chain: ChainEntry[]) => [...chain.filter((e) => e.provider === 'groq'), ...chain.filter((e) => e.provider !== 'groq')]

/** The chat as text, newest part kept when it is long. */
export function transcript(rows: { role: string; content: string }[], maxChars = 6000): string {
  const lines = rows.map((r) => `${r.role === 'customer' ? 'Customer' : 'Sylvie'}: ${r.content.replace(/\s+/g, ' ').slice(0, 500)}`)
  const out: string[] = []
  let size = 0
  for (const line of lines.reverse()) {
    if (size + line.length > maxChars) break
    out.unshift(line)
    size += line.length + 1
  }
  return out.join('\n')
}

async function ask(deps: LearnDeps, persona: PersonaData, channel: string, chat: string): Promise<{ learned: Learned; model: string } | 'unreadable' | 'unavailable'> {
  let replied = false
  for (const entry of groqFirst(deps.chain)) {
    try {
      const reply = await deps.call(entry, {
        messages: [
          { role: 'system', content: INSTRUCTIONS },
          { role: 'user', content: `Current notes:\n${JSON.stringify(persona)}\n\nChat (${channel}):\n${chat}` },
        ],
        tools: [],
      }, { idleMs: 12_000 })
      replied = true
      const learned = parseLearned(reply.content)
      if (learned) return { learned, model: entry.model }
    } catch (err) {
      if (!(err instanceof ProviderError)) throw err
    }
  }
  return replied ? 'unreadable' : 'unavailable'
}

export async function learnFromChats(deps: LearnDeps): Promise<{ learned: { id: string; model: string }[]; skipped: string[] }> {
  const { sql } = deps
  const started = Date.now()
  const quiet = `${deps.quietMinutes ?? 10} minutes`
  // updated_at as text keeps its microseconds (a JS Date would drop them and the chat would look
  // unread forever).
  const convs = (await sql`SELECT c.id, c.user_id, c.channel, c.updated_at::text AS updated_at FROM conversations c JOIN users u ON u.id = c.user_id
    WHERE u.persona_learning AND c.updated_at < now() - ${quiet}::interval AND (c.persona_at IS NULL OR c.persona_at < c.updated_at)
      AND EXISTS (SELECT 1 FROM messages m WHERE m.conversation_id = c.id AND m.role = 'customer')
    ORDER BY c.updated_at LIMIT ${deps.limit ?? 4}`) as ConvRow[]
  const learned: { id: string; model: string }[] = []
  const skipped: string[] = []

  for (const c of convs) {
    if (Date.now() - started > (deps.budgetMs ?? 20_000)) break
    const [messages, personas] = (await sql.transaction([
      sql`SELECT role, content FROM messages WHERE conversation_id = ${c.id} AND role IN ('customer', 'sylvie') AND content <> '' ORDER BY id`,
      sql`SELECT data FROM personas WHERE user_id = ${c.user_id}`,
    ])) as [{ role: string; content: string }[], { data: PersonaData }[]]
    const persona = personas[0]?.data ?? emptyPersona()
    const result = await ask(deps, persona, c.channel, transcript(messages))
    // Providers busy: try again next run. A reply we can't read: don't retry this chat forever.
    if (result === 'unavailable') break
    if (result === 'unreadable') {
      await sql`UPDATE conversations SET persona_at = ${c.updated_at}::timestamptz WHERE id = ${c.id}`
      skipped.push(c.id)
      continue
    }
    const next = mergeLearned(persona, result.learned, messages.filter((m) => m.role === 'customer').map((m) => m.content))
    // persona_at is the updated_at we read, so a message sent meanwhile is read next time.
    await sql.transaction([
      sql`INSERT INTO personas (user_id, data, updated_at) VALUES (${c.user_id}, ${JSON.stringify(next)}::jsonb, now())
          ON CONFLICT (user_id) DO UPDATE SET data = EXCLUDED.data, updated_at = now()`,
      sql`UPDATE conversations SET persona_at = ${c.updated_at}::timestamptz, summary = coalesce(${result.learned.summary ?? null}, summary),
          topic = coalesce(topic, ${result.learned.topic ?? null}) WHERE id = ${c.id}`,
    ])
    learned.push({ id: c.id, model: result.model })
  }
  return { learned, skipped }
}
