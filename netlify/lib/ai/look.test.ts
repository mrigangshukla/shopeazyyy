import { describe, expect, it } from 'vitest'
import { ProviderError, type CallModel } from './client.ts'
import { lookAtPhoto } from './look.ts'

const chain = [
  { provider: 'gemini', model: 'gemini-3.5-flash' },
  { provider: 'gemini', model: 'gemini-3.5-flash-lite' },
  { provider: 'groq', model: 'openai/gpt-oss-120b' },
] as const
const photo = 'data:image/jpeg;base64,AAAA'

describe('lookAtPhoto', () => {
  it('asks a Gemini lite model first and sends it the photo', async () => {
    const asked: string[] = []
    const call: CallModel = async (entry, req) => {
      asked.push(entry.model)
      expect(JSON.stringify(req.messages)).toContain(photo)
      return { content: '{"product": true, "description": "red running shoes"}', toolCalls: [] }
    }
    expect(await lookAtPhoto({ chain: [...chain], photo, call })).toEqual({ look: { product: true, description: 'red running shoes', also: [] }, entry: chain[1] })
    expect(asked).toEqual(['gemini-3.5-flash-lite'])
  })
  it('falls back to the next Gemini model, never to Groq, and gives up with null', async () => {
    const asked: string[] = []
    const call: CallModel = async (entry) => {
      asked.push(entry.model)
      throw new ProviderError('rate_limited', 'quota')
    }
    expect(await lookAtPhoto({ chain: [...chain], photo, call })).toBeNull()
    expect(asked).toEqual(['gemini-3.5-flash-lite', 'gemini-3.5-flash'])
  })
  it('skips models out of quota and the admin "Gemini down" switch', async () => {
    const call: CallModel = async () => { throw new Error('should not be called') }
    const cooling = new Map([['gemini:gemini-3.5-flash', Date.now() + 60_000], ['gemini:gemini-3.5-flash-lite', Date.now() + 60_000]])
    expect(await lookAtPhoto({ chain: [...chain], photo, call, coolingUntil: cooling })).toBeNull()
    expect(await lookAtPhoto({ chain: [...chain], photo, call, simulateDown: ['gemini'] })).toBeNull()
  })
})
