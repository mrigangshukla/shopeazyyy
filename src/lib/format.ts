const inr = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
})

/** Formats a rupee amount in Indian style, e.g. 125000 -> "₹1,25,000". */
export function formatINR(amount: number): string {
  return inr.format(Math.round(amount))
}
