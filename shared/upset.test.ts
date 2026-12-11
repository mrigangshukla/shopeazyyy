import { describe, expect, it } from 'vitest'
import { detectUpset } from './upset.ts'

describe('detectUpset', () => {
  it('fires on strong words and repeated complaints, in English and Hinglish', () => {
    expect(detectUpset('This is the worst service ever').upset).toBe(true)
    expect(detectUpset('Third time asking, where is my refund').upset).toBe(true)
    expect(detectUpset('Kitni baar bolu, refund kab aayega').upset).toBe(true)
    expect(detectUpset('Ekdum bakwas packaging').upset).toBe(true)
  })
  it('stays quiet on ordinary questions and on order IDs or UPI in capitals', () => {
    expect(detectUpset('Where is my order SEZ-200003?').upset).toBe(false)
    expect(detectUpset('I paid by UPI, is COD available too?').upset).toBe(false)
    expect(detectUpset('Can I get this in black?').upset).toBe(false)
    expect(detectUpset('Wow, great!!!').upset).toBe(false)
    expect(detectUpset("I'm still not sure which size to get").upset).toBe(false)
    expect(detectUpset('I have a complaint about the colour').upset).toBe(false)
    expect(detectUpset('Still not received my refund').upset).toBe(true)
  })
  it('needs two weaker signals: capitals plus "!!!", or the same order raised again', () => {
    expect(detectUpset('WHERE IS MY ORDER!!!')).toEqual({ upset: true, signals: ['writing in capitals', '"!!!"'] })
    const earlier = ['Where is SEZ-200003?', 'SEZ-200003 has not come']
    expect(detectUpset('What about SEZ-200003??? Hello???', earlier).upset).toBe(true)
  })
})
