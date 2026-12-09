import { describe, expect, it } from 'vitest'
import { formatINR } from './format'

describe('formatINR', () => {
  it('uses Indian digit grouping', () => {
    expect(formatINR(125000)).toBe('₹1,25,000')
  })

  it('rounds to whole rupees', () => {
    expect(formatINR(499.6)).toBe('₹500')
  })
})
