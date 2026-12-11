// Dev-only Vite plugin: serves netlify/functions/*.ts under their `config.path`, so `npm run dev`
// runs the API locally without the Netlify CLI. Functions are reloaded on each request.
import { readdirSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Plugin, ViteDevServer } from 'vite'

type Handler = (req: Request, context: unknown) => Promise<Response>
interface FnModule { default: Handler; config?: { path?: string | string[] } }

const DIR = 'netlify/functions'

function matches(pattern: string, pathname: string): boolean {
  if (pattern.endsWith('/*')) return pathname === pattern.slice(0, -2) || pathname.startsWith(pattern.slice(0, -1))
  return pathname === pattern
}

async function findFunction(server: ViteDevServer, pathname: string): Promise<FnModule | null> {
  for (const file of readdirSync(DIR).filter((f) => f.endsWith('.ts'))) {
    const mod = (await server.ssrLoadModule(`/${DIR}/${file}`)) as FnModule
    const paths = [mod.config?.path ?? []].flat()
    if (paths.some((p) => matches(p, pathname))) return mod
  }
  return null
}

async function toRequest(req: IncomingMessage, origin: string): Promise<Request> {
  const chunks: Buffer[] = []
  for await (const c of req) chunks.push(c as Buffer)
  const headers = new Headers()
  for (const [k, v] of Object.entries(req.headers)) if (v !== undefined) headers.set(k, Array.isArray(v) ? v.join(', ') : v)
  const hasBody = req.method !== 'GET' && req.method !== 'HEAD' && chunks.length > 0
  return new Request(new URL(req.url ?? '/', origin), { method: req.method, headers, body: hasBody ? Buffer.concat(chunks) : undefined })
}

async function send(res: ServerResponse, response: Response): Promise<void> {
  res.statusCode = response.status
  response.headers.forEach((value, key) => { if (key !== 'set-cookie') res.setHeader(key, value) })
  const cookies = response.headers.getSetCookie()
  if (cookies.length) res.setHeader('set-cookie', cookies)
  // Pass the body through as it arrives, so streamed replies (Sylvie) stream in dev too.
  if (!response.body) return void res.end()
  for await (const chunk of response.body) res.write(chunk)
  res.end()
}

export function netlifyFunctions(): Plugin {
  return {
    name: 'shopeazyyy-netlify-functions',
    apply: 'serve',
    configureServer(server) {
      // Rebuild prompts.gen.ts and help.gen.ts when a prompt or help article changes.
      server.watcher.add(['prompts', 'help'])
      server.watcher.on('change', (file) => {
        if (/[\\/](prompts|help)[\\/][^\\/]+\.md$/.test(file)) void import('./build-prompts.ts').then((m) => m.buildPrompts())
      })
      server.middlewares.use(async (req, res, next) => {
        const pathname = (req.url ?? '').split('?')[0]
        if (!pathname.startsWith('/api/')) return next()
        try {
          const fn = await findFunction(server, pathname)
          if (!fn) { res.statusCode = 404; res.setHeader('content-type', 'application/json'); return res.end('{"error":"Not found"}') }
          const host = req.headers.host ?? 'localhost:5173'
          await send(res, await fn.default(await toRequest(req, `http://${host}`), {}))
        } catch (err) {
          server.ssrFixStacktrace(err as Error)
          console.error(err)
          res.statusCode = 500
          res.end('{"error":"Function crashed; see the terminal"}')
        }
      })
    },
  }
}
