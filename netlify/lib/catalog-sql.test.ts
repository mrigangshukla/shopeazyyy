import { describe, expect, it } from 'vitest'
import { parseFilters } from '../../shared/shop.ts'
import { listingWhere, sortSizes } from './catalog-sql.ts'

describe('listingWhere', () => {
  it('parameterises every user value', () => {
    const f = parseFilters(new URLSearchParams("category=mens&q=50%_off'--&color=Black&min=100&seller=volt-bazaar&instock=1"))
    const { where, params } = listingWhere(f)
    expect(where).not.toContain("'--")
    expect(where).not.toContain('Black')
    expect(params).toEqual(['mens', '%50\\%\\_off\'--%', 100, ['Black'], 'volt-bazaar'])
    expect(where).toContain('$5')
    expect(where).toContain('coalesce(v.stock, 0) > 0')
  })

  it('numbers parameters from the given start', () => {
    expect(listingWhere(parseFilters(new URLSearchParams('category=books')), 3).where).toContain('p.category_id = $3')
  })
})

describe('sortSizes', () => {
  it('orders letter sizes, then numbers, then the rest', () => {
    expect(sortSizes(['XL', 'S', 'UK 10', 'UK 7', 'M', '32', '28', 'Paperback'])).toEqual(['S', 'M', 'XL', 'UK 7', 'UK 10', '28', '32', 'Paperback'])
  })
})
