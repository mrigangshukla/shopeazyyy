/** Next 00:00 in India (IST, UTC+5:30): when Deals of the Day change. */
export function nextMidnightIST(now = new Date()): Date {
  const IST = 5.5 * 3600_000
  const local = new Date(now.getTime() + IST)
  local.setUTCHours(24, 0, 0, 0)
  return new Date(local.getTime() - IST)
}
