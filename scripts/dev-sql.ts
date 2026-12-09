// Runs one SQL statement against the DEV database branch, for tests and debugging. Refuses to run
// anywhere else. Usage: npm run dev:sql -- "SELECT count(*) FROM orders"
import { readFileSync } from 'node:fs'
import { connect } from './db.ts'

const dev = readFileSync('.env.dev.local', 'utf8').match(/^DATABASE_URL_UNPOOLED=(.+)$/m)?.[1]
if (!dev || process.env.DATABASE_URL_UNPOOLED !== dev) throw new Error('Refusing to run: not pointed at the dev branch (.env.dev.local)')
const statement = process.argv.slice(2).join(' ')
if (!statement) throw new Error('Pass a SQL statement')

const c = connect()
await c.connect()
try {
  const r = await c.query(statement)
  console.log(r.rows?.length ? JSON.stringify(r.rows) : `${r.command} ${r.rowCount ?? ''}`)
} finally {
  await c.end()
}
