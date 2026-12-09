// Shared helpers for scripts that talk to Postgres directly (migrations, seeding).
// Uses the direct (unpooled) connection, which supports multi-statement SQL and transactions.
import pg from 'pg'

export function connect(): pg.Client {
  const url = process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL
  if (!url) {
    throw new Error('DATABASE_URL_UNPOOLED (or DATABASE_URL) is not set. Run `neon env pull` or check .env.local.')
  }
  // Neon requires TLS; verify-full keeps today's strict behaviour and silences pg's sslmode warning.
  return new pg.Client({ connectionString: url.replace(/sslmode=(require|prefer|verify-ca)/, 'sslmode=verify-full') })
}
