/** Only follow same-site paths after sign-in, so ?next= can't send people to another website. */
export function safeNext(next: string | null): string {
  if (!next || !next.startsWith('/') || next.startsWith('//') || next.startsWith('/\\')) return '/'
  return next
}
