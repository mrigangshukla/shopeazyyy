import { describe, expect, it } from 'vitest'
import { adviseSize, fitLean, sortSizes } from './size.ts'

const fit = (runs_small: number, true_to_size: number, runs_large: number) => ({ runs_small, true_to_size, runs_large })

describe('sortSizes', () => {
  it('orders letter, waist and UK sizes', () => {
    expect(sortSizes(['XL', 'S', 'M', 'L', 'S'])).toEqual(['S', 'M', 'L', 'XL'])
    expect(sortSizes(['32', '28', '30'])).toEqual(['28', '30', '32'])
    expect(sortSizes(['UK 10', 'UK 8', 'UK 9'])).toEqual(['UK 8', 'UK 9', 'UK 10'])
  })
})

describe('fitLean', () => {
  it('needs 3 votes and half of them agreeing', () => {
    expect(fitLean(fit(2, 0, 0))).toBeNull()
    expect(fitLean(fit(3, 1, 0))).toBe('small')
    expect(fitLean(fit(1, 1, 1))).toBeNull()
    expect(fitLean(fit(0, 5, 1))).toBe('true')
  })
})

describe('adviseSize', () => {
  const sizes = ['S', 'M', 'L', 'XL']
  it('goes one size up when it runs small, from the size bought most', () => {
    expect(adviseSize(sizes, fit(4, 1, 0), ['M', 'M', 'L'], [])).toEqual({ size: 'L', usual: 'M', reason: 'Reviews say it runs small, so L rather than your usual M.' })
  })
  it('goes one size down when it runs large, and keeps the usual size when it fits', () => {
    expect(adviseSize(sizes, fit(0, 1, 4), ['M'], [])?.size).toBe('S')
    expect(adviseSize(sizes, fit(0, 4, 0), ['M'], [])?.reason).toBe('Your usual M should fit: reviews say it fits true to size.')
  })
  it('uses the profile when nothing was bought, and gives no advice without a usual size it comes in', () => {
    expect(adviseSize(['UK 8', 'UK 9'], fit(0, 0, 0), [], ['UK 9'])?.reason).toBe('Your usual UK 9 should fit: there are few fit notes in reviews yet.')
    expect(adviseSize(sizes, fit(3, 0, 0), ['XXL'], ['UK 9'])).toBeNull()
  })
  it("says so when there's no size further up", () => {
    expect(adviseSize(sizes, fit(4, 0, 0), ['XL'], [])).toMatchObject({ size: 'XL', reason: "Your usual XL should fit: reviews say it runs small, but it doesn't come in a size up." })
  })
})
