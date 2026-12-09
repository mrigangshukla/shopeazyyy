import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// .env.example is committed to a public repo: it must only ever list names, never values.
describe('.env.example', () => {
  it('contains no values', () => {
    const withValues = readFileSync('.env.example', 'utf8')
      .split('\n')
      .map((line) => line.match(/^([A-Z0-9_]+)=(.*)$/))
      .filter((m): m is RegExpMatchArray => m !== null && m[2].replace(/#.*$/, '').trim() !== '')
      .map((m) => m[1])
    expect(withValues).toEqual([])
  })
})
