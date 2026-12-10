import { describe, expect, it } from 'vitest'
import { chooseOpener, type OpenerFacts } from './opener.ts'

const none: OpenerFacts = { payments: [], refunds: [], arrivingToday: [] }

describe('chooseOpener', () => {
  it('says nothing when nothing happened', () => {
    expect(chooseOpener(none)).toBeNull()
  })
  it('puts a failed payment first, unless a later payment for that cart went through', () => {
    const facts: OpenerFacts = { ...none, payments: [{ status: 'failed_deducted', amount: 1149, settled: false }], arrivingToday: ['SEZ-200001'] }
    expect(chooseOpener(facts)?.text).toContain('payment of ₹1,149 failed')
    expect(chooseOpener({ ...facts, payments: [{ status: 'failed_deducted', amount: 1149, settled: true }] })?.key).toBe('arriving-SEZ-200001')
  })
  it('tells a declined payment took no money', () => {
    expect(chooseOpener({ ...none, payments: [{ status: 'declined', amount: 499, settled: false }] })?.text).toContain('no money was taken')
  })
  it('mentions a pending refund and where it goes', () => {
    const o = chooseOpener({ ...none, refunds: [{ order_id: 'SEZ-200002', amount: 1348, to: 'wallet' }] })
    expect(o).toMatchObject({ key: 'refund-SEZ-200002', ask: 'When will my refund for SEZ-200002 arrive?' })
    expect(o?.text).toContain('ShopEazyyy wallet')
  })
})
