// Reads a server-sent-events body and yields each `data:` payload (multi-line data is joined).

export async function* sseData(body: ReadableStream<Uint8Array>): AsyncGenerator<string> {
  const reader = body.getReader()
  const decoder = new TextDecoder()
  let buf = ''
  let data: string[] = []
  const flush = function* () {
    if (data.length) yield data.join('\n')
    data = []
  }
  try {
    for (;;) {
      const { value, done } = await reader.read()
      if (done) break
      buf += decoder.decode(value, { stream: true })
      let nl: number
      while ((nl = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, nl).replace(/\r$/, '')
        buf = buf.slice(nl + 1)
        if (line === '') yield* flush()
        else if (line.startsWith('data:')) data.push(line.slice(5).replace(/^ /, ''))
        // comments (": keep-alive") and other fields are ignored
      }
    }
    if (buf.startsWith('data:')) data.push(buf.slice(5).replace(/^ /, ''))
    yield* flush()
  } finally {
    reader.releaseLock()
  }
}
