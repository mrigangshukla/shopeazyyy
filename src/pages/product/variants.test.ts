import { describe, expect, it } from 'vitest'
import type { Variant } from '../../../shared/shop.ts'
import { dimensions, findVariant, initialSelection, isAvailable } from './variants.ts'

const v = (id: string, color: string | null, size: string | null, stock: number, option: string | null = null): Variant => ({ id, color, size, option, price: 999, stock })
const shirt = [v('B-S', 'Black', 'S', 0), v('B-M', 'Black', 'M', 3), v('W-S', 'White', 'S', 5), v('W-M', 'White', 'M', 0)]

describe('variant picker', () => {
  it('lists the dimensions in use', () => {
    expect(dimensions(shirt)).toEqual([
      { dim: 'color', values: ['Black', 'White'] },
      { dim: 'size', values: ['S', 'M'] },
    ])
  })

  it('needs every dimension before it picks a variant', () => {
    expect(findVariant(shirt, { color: 'Black' })).toBeUndefined()
    expect(findVariant(shirt, { color: 'Black', size: 'M' })?.id).toBe('B-M')
  })

  it('lists sizes in wearing order whatever order the variants are in', () => {
    const vs = ['UK 10', 'UK 6', 'UK 8'].map((size, i) => ({ id: `v${i}`, color: null, size, option: null, price: 999, stock: 3 }))
    expect(dimensions(vs)).toEqual([{ dim: 'size', values: ['UK 6', 'UK 8', 'UK 10'] }])
  })
  it('disables sizes that are sold out in the chosen colour', () => {
    expect(isAvailable(shirt, { color: 'Black' }, 'size', 'S')).toBe(false)
    expect(isAvailable(shirt, { color: 'White' }, 'size', 'S')).toBe(true)
    expect(isAvailable(shirt, { size: 'M' }, 'color', 'White')).toBe(false)
  })

  it('opens on an in-stock colour without pre-picking a size', () => {
    expect(initialSelection(shirt)).toEqual({ color: 'Black' })
  })

  it('handles single-variant products', () => {
    const book = [v('PB', null, null, 4, 'Paperback'), v('HC', null, null, 0, 'Hardcover')]
    expect(initialSelection(book)).toEqual({ option: 'Paperback' })
    expect(findVariant(book, { option: 'Paperback' })?.id).toBe('PB')
    const std = [v('STD', null, null, 2)]
    expect(findVariant(std, {})?.id).toBe('STD')
  })
})
