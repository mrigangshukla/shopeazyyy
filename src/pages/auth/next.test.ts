import { describe, expect, it } from 'vitest'
import { safeNext } from './next.ts'

describe('safeNext', () => {
  it('keeps same-site paths', () => {
    expect(safeNext('/account')).toBe('/account')
    expect(safeNext('/shop?c=books')).toBe('/shop?c=books')
  })
  it('rejects other sites and junk', () => {
    expect(safeNext('https://evil.example')).toBe('/')
    expect(safeNext('//evil.example')).toBe('/')
    expect(safeNext('/\\evil.example')).toBe('/')
    expect(safeNext(null)).toBe('/')
  })
})
