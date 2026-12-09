import { describe, expect, it } from 'vitest'
import { afterFailedLogin, fieldErrors, isLocked, maskEmail, readCookie, sessionCookie, signUpSchema } from './rules.ts'

describe('sign-up validation', () => {
  it('normalises username and email', () => {
    const r = signUpSchema.parse({ username: ' Priya.S ', email: 'PRIYA@Example.com ', password: 'longenough' })
    expect(r.username).toBe('priya.s')
    expect(r.email).toBe('priya@example.com')
    expect(r.name).toBeUndefined()
  })

  it('reports one message per bad field', () => {
    const r = signUpSchema.safeParse({ username: 'a!', email: 'nope', password: 'short', phone: '12345' })
    expect(r.success).toBe(false)
    if (!r.success) expect(Object.keys(fieldErrors(r.error)).sort()).toEqual(['email', 'password', 'phone', 'username'])
  })

  it('accepts Indian mobile numbers with or without +91', () => {
    expect(signUpSchema.safeParse({ username: 'abc', email: 'a@b.co', password: '12345678', phone: '+91 98765 43210' }).success).toBe(true)
    expect(signUpSchema.safeParse({ username: 'abc', email: 'a@b.co', password: '12345678', phone: '9876543210' }).success).toBe(true)
  })
})

describe('login lock-out', () => {
  const now = new Date('2026-12-09T10:00:00Z')

  it('locks for 15 minutes on the fifth wrong password', () => {
    let s = { failed_logins: 0, locked_until: null as Date | null }
    for (let i = 0; i < 4; i++) s = afterFailedLogin(s, now)
    expect(s.failed_logins).toBe(4)
    expect(isLocked(s, now)).toBe(false)
    s = afterFailedLogin(s, now)
    expect(isLocked(s, now)).toBe(true)
    expect(isLocked(s, new Date(now.getTime() + 15 * 60_000 + 1))).toBe(false)
  })

  it('starts counting again after a lock expires', () => {
    const expired = { failed_logins: 0, locked_until: new Date(now.getTime() - 1000) }
    expect(afterFailedLogin(expired, now)).toEqual({ failed_logins: 1, locked_until: null })
  })
})

describe('cookies and masking', () => {
  it('builds a secure HttpOnly session cookie and reads it back', () => {
    const c = sessionCookie('abc123', true)
    expect(c).toContain('HttpOnly')
    expect(c).toContain('Secure')
    expect(c).toContain('SameSite=Lax')
    expect(readCookie('x=1; sez_session=abc123; y=2', 'sez_session')).toBe('abc123')
    expect(readCookie(null, 'sez_session')).toBeNull()
  })

  it('masks emails', () => {
    expect(maskEmail('priya.sharma@gmail.com')).toBe('pr***@gmail.com')
  })
})
