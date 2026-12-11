import { describe, expect, it } from 'vitest'
import { parseLook, PHOTO_DATA_URL, photoNote, splitPhoto } from './photo.ts'

describe('parseLook', () => {
  it('reads the JSON, even wrapped in a code fence, and cleans the description', () => {
    expect(parseLook('```json\n{"product": true, "description": "black [leather]\\nankle boots"}\n```')).toEqual({ product: true, description: 'black leather ankle boots', also: [] })
    expect(parseLook('{"product": true, "description": "running shorts", "also": ["grey running shoes", 3, "socks", "cap"]}')?.also).toEqual(['grey running shoes', 'socks'])
  })
  it('rejects anything else', () => {
    expect(parseLook('Black ankle boots')).toBeNull()
    expect(parseLook('{"product": "yes", "description": "boots"}')).toBeNull()
    expect(parseLook('{"product": true, "description": "  "}')).toBeNull()
  })
})

describe('photo notes', () => {
  it('stand in for the photo and split back out of the stored message', () => {
    expect(photoNote({ product: true, description: 'running shorts', also: ['grey running shoes'] })).toBe('[Photo: running shorts; also in it: grey running shoes]')
    const stored = `${photoNote({ product: true, description: 'navy cotton kurta', also: [] })}\nIn red?`
    expect(stored).toBe('[Photo: navy cotton kurta]\nIn red?')
    expect(splitPhoto(stored)).toEqual({ photo: 'navy cotton kurta', text: 'In red?' })
    expect(splitPhoto('Hello')).toEqual({ photo: null, text: 'Hello' })
    expect(photoNote({ product: false, description: 'a cat on a sofa', also: [] })).toBe("[Photo: a cat on a sofa (not something we'd sell)]")
    expect(photoNote(null)).toBe("[Photo: couldn't be viewed right now]")
  })
  it('accepts only image data URLs', () => {
    expect(PHOTO_DATA_URL.test('data:image/jpeg;base64,/9j/4AAQSkZJRg==')).toBe(true)
    expect(PHOTO_DATA_URL.test('data:text/html;base64,PGh0bWw+')).toBe(false)
    expect(PHOTO_DATA_URL.test('https://example.com/a.jpg')).toBe(false)
  })
})
