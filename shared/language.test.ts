import { describe, expect, it } from 'vitest'
import { detectLanguage } from './language.ts'

describe('detectLanguage', () => {
  it('reads English, even with Indian words or a PIN code in it', () => {
    expect(detectLanguage('How fast can you deliver to 560034?')).toBe('english')
    expect(detectLanguage('The hair oil in order SEZ-100004 arrived with a broken bottle.')).toBe('english')
    expect(detectLanguage('Show me a cotton kurta under ₹1,500')).toBe('english')
    expect(detectLanguage('wireless earbuds under 2000')).toBe('english')
    expect(detectLanguage('Yes, go ahead.')).toBe('english')
  })
  it('reads Hinglish', () => {
    expect(detectLanguage('mera order kahan hai')).toBe('hinglish')
    expect(detectLanguage('Achhe wireless earbuds dikhao')).toBe('hinglish')
    expect(detectLanguage('haan kar do')).toBe('hinglish')
    expect(detectLanguage('mera order?')).toBe('hinglish')
    expect(detectLanguage('Hi Sylvie, kaise ho?')).toBe('hinglish')
  })
  it('reads Hindi in Devanagari', () => {
    expect(detectLanguage('मेरा ऑर्डर कहाँ है?')).toBe('hindi')
  })
})
