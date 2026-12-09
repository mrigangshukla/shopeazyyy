// Applies db/migrations/*.sql in order, once each. Run: npm run db:migrate
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { connect } from './db.ts'

const dir = 'db/migrations'

const client = connect()
await client.connect()
try {
  await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
    name text PRIMARY KEY,
    applied_at timestamptz NOT NULL DEFAULT now()
  )`)
  const done = new Set((await client.query<{ name: string }>('SELECT name FROM schema_migrations')).rows.map((r) => r.name))
  const files = readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()
  let applied = 0
  for (const file of files) {
    if (done.has(file)) continue
    const sql = readFileSync(join(dir, file), 'utf8')
    await client.query('BEGIN')
    try {
      await client.query(sql)
      await client.query('INSERT INTO schema_migrations (name) VALUES ($1)', [file])
      await client.query('COMMIT')
      console.log(`applied ${file}`)
      applied++
    } catch (err) {
      await client.query('ROLLBACK')
      throw err
    }
  }
  console.log(applied ? `${applied} migration(s) applied.` : 'Database is up to date.')
} finally {
  await client.end()
}
