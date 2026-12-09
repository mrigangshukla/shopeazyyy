// Small helpers for JSON APIs in Netlify Functions.
import type { z } from 'zod'
import { fieldErrors } from '../../shared/auth/rules.ts'

export class HttpError extends Error {
  status: number
  fields?: Record<string, string>
  constructor(status: number, message: string, fields?: Record<string, string>) {
    super(message)
    this.status = status
    this.fields = fields
  }
}

export function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers } })
}

/**
 * Parses and validates a JSON body. Requiring a JSON content type also blocks cross-site form posts
 * (a browser can't send one without a CORS preflight), which together with SameSite cookies covers CSRF.
 */
export async function body<T extends z.ZodType>(req: Request, schema: T): Promise<z.infer<T>> {
  if (!req.headers.get('content-type')?.includes('application/json')) throw new HttpError(415, 'Expected a JSON body')
  let data: unknown
  try {
    data = await req.json()
  } catch {
    throw new HttpError(400, 'Invalid JSON')
  }
  const parsed = schema.safeParse(data)
  if (!parsed.success) {
    const fields = fieldErrors(parsed.error)
    throw new HttpError(400, Object.values(fields)[0] ?? 'Invalid input', fields)
  }
  return parsed.data
}

/** Runs a handler and turns thrown HttpErrors (and anything unexpected) into JSON responses. */
export async function handle(fn: () => Promise<Response>): Promise<Response> {
  try {
    return await fn()
  } catch (err) {
    if (err instanceof HttpError) return json({ error: err.message, fields: err.fields }, err.status)
    console.error(err)
    return json({ error: 'Something went wrong on our side. Please try again.' }, 500)
  }
}

export const isSecure = (req: Request) => new URL(req.url).protocol === 'https:'
