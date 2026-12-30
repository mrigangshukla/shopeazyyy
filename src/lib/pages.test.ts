import { describe, expect, it } from 'vitest'
import { pageNumbers } from './pages.ts'
import { SWATCH, tickColor } from './swatches.ts'

describe('pageNumbers', () => {
  it.each([
    [1, 1, [1]],
    [1, 3, [1, 2, 3]],
    [1, 10, [1, 2, 0, 10]],
    [5, 10, [1, 0, 4, 5, 6, 0, 10]],
    [10, 10, [1, 0, 9, 10]],
    [3, 5, [1, 2, 3, 4, 5]],
    [4, 7, [1, 2, 3, 4, 5, 6, 7]], // a gap of one page shows that page, not dots
  ])('page %i of %i', (page, pages, want) => expect(pageNumbers(page, pages)).toEqual(want))
})

describe('tickColor', () => {
  it('is dark on light colours and light on dark ones', () => {
    expect(tickColor(SWATCH.White)).toBe('#000000')
    expect(tickColor(SWATCH.Beige)).toBe('#000000')
    expect(tickColor(SWATCH.Navy)).toBe('#ffffff')
    expect(tickColor(SWATCH.Black)).toBe('#ffffff')
  })
})
