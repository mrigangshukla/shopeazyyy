// Forgotten passwords: someone who can't sign in asks Sylvie, who opens a 'password_reset' ticket
// and shows them its number and a private 6-digit PIN (on screen only: the PIN never goes to the
// AI or into the chat history; the database keeps only a hash). With both they open the ticket at
// /tickets/lookup, where the team posts a temporary password after checking the details.
import { createHash, randomInt } from 'node:crypto'

export const pinHash = (ticketId: string, pin: string) => createHash('sha256').update(`ticket-pin:${ticketId}:${pin}`).digest('hex')
export const newPin = () => String(randomInt(0, 1_000_000)).padStart(6, '0')

/** At most this many reset tickets per visitor per day, and this many wrong PINs per hour. */
export const RESETS_PER_DAY = 3
export const WRONG_PINS_PER_HOUR = 5
