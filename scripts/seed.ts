// Wipes the store tables and loads freshly generated fake data. Run: npm run db:seed
import { readFileSync } from 'node:fs'
import type pg from 'pg'
import { hashPassword } from '../shared/auth/password.ts'
import { cloudinaryUrl } from '../shared/images.ts'
import { generate } from '../shared/seed/generate.ts'
import { connect } from './db.ts'

const data = generate(new Date())

// Truncate in one statement so foreign keys don't get in the way.
const TABLES = ['review_summaries', 'uploads', 'messages', 'conversations', 'personas', 'reviews', 'refunds', 'order_items', 'orders', 'addresses', 'variants', 'products', 'sellers', 'users', 'categories']

const cloud = process.env.CLOUDINARY_CLOUD_NAME
if (!cloud) throw new Error('CLOUDINARY_CLOUD_NAME is not set in .env.local')

async function insert(client: pg.Client, table: string, rows: Record<string, unknown>[], batch = 200) {
  if (!rows.length) return
  const cols = Object.keys(rows[0])
  for (let i = 0; i < rows.length; i += batch) {
    const chunk = rows.slice(i, i + batch)
    const values: unknown[] = []
    const tuples = chunk.map((row, r) => `(${cols.map((c, j) => { values.push(row[c]); return `$${r * cols.length + j + 1}` }).join(', ')})`)
    await client.query(`INSERT INTO ${table} (${cols.join(', ')}) VALUES ${tuples.join(', ')}`, values)
  }
  console.log(`  ${table.padEnd(14)} ${rows.length}`)
}

const client = connect()
await client.connect()
try {
  await client.query('BEGIN')
  await client.query(`TRUNCATE ${TABLES.join(', ')} RESTART IDENTITY CASCADE`)

  const users = await Promise.all(
    data.users.map(async ({ password, ...u }) => ({ ...u, password_hash: await hashPassword(password) })),
  )

  console.log('Seeding:')
  await insert(client, 'categories', data.categories as never)
  await insert(client, 'sellers', data.sellers as never)
  await insert(client, 'products', data.products.map(({ photo_query: _q, ...p }) => ({ ...p, image: cloudinaryUrl(cloud, p.image) })))
  await insert(client, 'variants', data.variants as never)
  await insert(client, 'users', users)
  await insert(client, 'addresses', data.addresses as never)
  await insert(client, 'orders', data.orders.map((o) => ({ ...o, address: JSON.stringify(o.address) })))
  await insert(client, 'order_items', data.orderItems as never)
  await insert(client, 'refunds', data.refunds as never)
  await insert(client, 'reviews', data.reviews as never)
  // "Customers say…" summaries made earlier by npm run reviews:summarise (no AI quota spent here).
  const products = new Set(data.products.map((p) => p.id))
  const summaries = (JSON.parse(readFileSync('shared/seed/review-summaries.json', 'utf8')) as { product_id: string; summary: unknown }[]).filter((s) => products.has(s.product_id))
  await insert(client, 'review_summaries', summaries.map((s) => ({ ...s, summary: JSON.stringify(s.summary) })))
  await insert(client, 'personas', data.personas.map((p) => ({ ...p, data: JSON.stringify(p.data) })))
  // persona_at: seeded personas already reflect these chats, so the persona job skips them.
  await insert(client, 'conversations', data.conversations.map((c) => ({ ...c, persona_at: c.ended_at })) as never)
  await insert(client, 'messages', data.messages as never, 500)
  await client.query('COMMIT')
  console.log('Done. Demo logins: priya / rahul / ananya, password demo1234')
} catch (err) {
  await client.query('ROLLBACK')
  throw err
} finally {
  await client.end()
}
