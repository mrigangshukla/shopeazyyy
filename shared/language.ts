// Which language a customer's message is in, so Sylvie answers in that language even when the
// earlier conversation (or their profile) was in another one. Hinglish is Hindi in Latin letters.

export type Language = 'english' | 'hinglish' | 'hindi'

// Common Hindi words in Latin letters that aren't also everyday English words.
const HINGLISH = new Set([
  'hai', 'hain', 'ho', 'hoon', 'tha', 'thi', 'kya', 'kab', 'kaise', 'kaisa', 'kahan', 'kahaan', 'kyun', 'kyu', 'kitna', 'kitne', 'kitni', 'kaun',
  'mera', 'meri', 'mere', 'mujhe', 'mujhko', 'hum', 'humein', 'aap', 'aapka', 'aapki', 'aapke', 'tum', 'tumhara',
  'nahi', 'nahin', 'haan', 'ji', 'accha', 'acha', 'achha', 'achhe', 'theek', 'thik', 'bhai', 'yaar', 'bahut', 'bohot', 'jaldi', 'abhi', 'kuch', 'sab',
  'karo', 'karna', 'karke', 'kar', 'karein', 'kijiye', 'chahiye', 'chahta', 'chahti', 'dikhao', 'dikhana', 'batao', 'bataye', 'bataiye', 'dedo',
  'hoga', 'hogi', 'raha', 'rahi', 'rahe', 'gaya', 'gayi', 'gaye', 'diya', 'liya', 'mila', 'mili', 'wala', 'wali', 'wale', 'sasta', 'sasti', 'lagbhag',
  'aur', 'bhi', 'ka', 'ki', 'ke', 'ko', 'se', 'mein', 'liye', 'agar', 'lekin', 'toh', 'kal', 'aaj',
])

export function detectLanguage(text: string): Language {
  if (/[ऀ-ॿ]/.test(text)) return 'hindi'
  const words = text.toLowerCase().match(/[a-z]+/g) ?? []
  if (!words.length) return 'english'
  const hits = words.filter((w) => HINGLISH.has(w)).length
  // Two Hindi words, or one in a very short message ("mera order?"), makes it Hinglish.
  return hits >= 2 || (hits === 1 && words.length <= 3) ? 'hinglish' : 'english'
}

export const LANGUAGE_RULE: Record<Language, string> = {
  english: "The customer's latest message is in English: reply in English, even if earlier messages or their profile were in Hinglish.",
  hinglish: "The customer's latest message is in Hinglish (Hindi in Latin letters): reply in natural Hinglish.",
  hindi: "The customer's latest message is in Hindi (Devanagari): reply in Hindi, in Devanagari.",
}
