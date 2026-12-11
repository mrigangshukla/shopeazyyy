// Is the customer upset? A cheap check on their words (English and Hinglish), run on every chat
// message. When it fires, Sylvie is told to apologise and offer a high-priority ticket, and the
// turn is flagged for the admin analytics. It errs on the side of not firing: a false alarm makes
// Sylvie apologise for nothing.

const STRONG = [
  'worst', 'pathetic', 'useless', 'ridiculous', 'fraud', 'scam', 'cheated', 'cheat', 'disgusting', 'terrible', 'horrible',
  'furious', 'fed up', 'sick of', 'unacceptable', 'shameful', 'nonsense', 'rubbish', 'liars?', 'lying', 'consumer court',
  'bakwas', 'bekaar', 'bekar', 'ghatiya', 'chor', 'dhokha', 'kya mazaak', 'had hai', 'pagal bana',
]
const REPEAT = ['third time', '3rd time', 'again and again', 'so many times', 'still (not|no|haven.?t) (received|delivered|refunded|got|come|arrived|refund|reply|update|response)', 'no one (is )?(helping|replying)', 'nobody (is )?(helping|replying)', 'kitni baar', 'kab tak', 'abhi tak nahi']
const strongRe = new RegExp(`\\b(${STRONG.join('|')})\\b`, 'i')
const repeatRe = new RegExp(`\\b(${REPEAT.join('|')})\\b`, 'i')

export interface Upset { upset: boolean; signals: string[] }

/** `latest`: the new customer message; `earlier`: their previous messages in this chat, oldest first. */
export function detectUpset(latest: string, earlier: string[] = []): Upset {
  const signals: string[] = []
  const strong = latest.match(strongRe)
  if (strong) signals.push(`said "${strong[0].toLowerCase()}"`)
  const repeat = latest.match(repeatRe)
  if (repeat) signals.push(`"${repeat[0].toLowerCase()}"`)
  const caps = (latest.match(/\b[A-Z]{3,}\b/g) ?? []).filter((w) => !/^(SEZ|UPI|COD|OTP|PIN|EMI|MRP|GST|USB|LED|XXL|XL)$/.test(w) && !/\d/.test(w))
  if (caps.length >= 2) signals.push('writing in capitals')
  if (/[!?]{3,}/.test(latest)) signals.push('"!!!"')
  // The same complaint again: an order or ticket ID they already raised in this chat.
  const ids = latest.match(/\b(SEZ-\d{6}|T-\d{4,})\b/gi) ?? []
  if (ids.some((id) => earlier.filter((m) => m.toUpperCase().includes(id.toUpperCase())).length >= 2)) signals.push('raising the same order again')
  // One strong word or "third time" is enough; capitals or "!!!" alone are not.
  return { upset: Boolean(strong || repeat) || signals.length >= 2, signals }
}
