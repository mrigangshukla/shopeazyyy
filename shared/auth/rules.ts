// Account rules shared by the server and the forms (validation, lock-outs, cookies).
import { z } from 'zod'

export const MAX_FAILED_LOGINS = 5
export const LOCK_MINUTES = 15
export const SESSION_DAYS = 30
export const SESSION_COOKIE = 'sez_session'

const username = z
  .string()
  .trim()
  .toLowerCase()
  .min(3, 'Username must be at least 3 characters')
  .max(20, 'Username must be at most 20 characters')
  .regex(/^[a-z0-9._]+$/, 'Use only letters, numbers, dots and underscores')
const email = z.string().trim().toLowerCase().email('Enter a valid email address').max(120)
const password = z.string().min(8, 'Password must be at least 8 characters').max(72, 'Password must be at most 72 characters')

export const signUpSchema = z.object({
  username,
  email,
  password,
  name: z.string().trim().max(60).optional().transform((v) => v || undefined),
  phone: z
    .string()
    .trim()
    .optional()
    .transform((v) => v || undefined)
    .refine((v) => !v || /^(\+91[\s-]?)?[6-9]\d{9}$/.test(v.replace(/\s/g, '')), 'Enter a 10-digit Indian mobile number'),
})
export const signInSchema = z.object({ identifier: z.string().trim().toLowerCase().min(1, 'Enter your username or email'), password: z.string().min(1, 'Enter your password') })
export const changePasswordSchema = z.object({ current: z.string().min(1, 'Enter your current password'), password })
export const deleteSchema = z.object({ password: z.string().min(1, 'Enter your password') })

export type SignUpInput = z.infer<typeof signUpSchema>

/** First error message per field, for showing next to form inputs. */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {}
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? 'form')
    out[key] ??= issue.message
  }
  return out
}

export interface LockState { failed_logins: number; locked_until: Date | null }

export function isLocked(u: LockState, now = new Date()): boolean {
  return u.locked_until !== null && u.locked_until > now
}

/** State after a wrong password: the fifth failure in a row locks the account for 15 minutes. */
export function afterFailedLogin(u: LockState, now = new Date()): LockState {
  // the server rejects sign-ins while locked, so a set locked_until here means the lock has expired
  const failed = (u.locked_until && !isLocked(u, now) ? 0 : u.failed_logins) + 1
  return failed >= MAX_FAILED_LOGINS
    ? { failed_logins: 0, locked_until: new Date(now.getTime() + LOCK_MINUTES * 60_000) }
    : { failed_logins: failed, locked_until: null }
}

export function minutesLeft(lockedUntil: Date, now = new Date()): number {
  return Math.max(1, Math.ceil((lockedUntil.getTime() - now.getTime()) / 60_000))
}

export function sessionCookie(token: string, secure: boolean): string {
  return [`${SESSION_COOKIE}=${token}`, 'Path=/', 'HttpOnly', 'SameSite=Lax', `Max-Age=${SESSION_DAYS * 86_400}`, secure ? 'Secure' : ''].filter(Boolean).join('; ')
}

export function clearSessionCookie(secure: boolean): string {
  return [`${SESSION_COOKIE}=`, 'Path=/', 'HttpOnly', 'SameSite=Lax', 'Max-Age=0', secure ? 'Secure' : ''].filter(Boolean).join('; ')
}

export function readCookie(header: string | null, name: string): string | null {
  if (!header) return null
  for (const part of header.split(';')) {
    const [k, ...v] = part.trim().split('=')
    if (k === name) return v.join('=') || null
  }
  return null
}

/** "pr***@gmail.com": used wherever an email is shown to someone other than its owner. */
export function maskEmail(email: string): string {
  const [user, domain] = email.split('@')
  if (!domain) return '***'
  return `${user.slice(0, 2)}***@${domain}`
}
