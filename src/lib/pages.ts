/** Page numbers to show, with 0 where pages are skipped: 1 0 4 5 6 0 10. */
export function pageNumbers(page: number, pages: number): number[] {
  const show = [...new Set([1, page - 1, page, page + 1, pages])].filter((n) => n >= 1 && n <= pages).sort((a, b) => a - b)
  return show.flatMap((n, i) => {
    const gap = i ? n - show[i - 1] : 1
    return gap === 2 ? [n - 1, n] : gap > 2 ? [0, n] : [n]
  })
}
