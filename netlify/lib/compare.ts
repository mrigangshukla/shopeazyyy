// Loads products for a side-by-side comparison (shared/compare.ts), in the order asked for.
import type { NeonQueryFunction } from '@neondatabase/serverless'
import type { CompareItem } from '../../shared/compare.ts'
import type { ReviewSummary } from '../../shared/review-summary.ts'
import { fitLean } from '../../shared/size.ts'
import { CARD_COLUMNS, CARD_CTES, CARD_JOINS, toCard, type CardRow } from './catalog-sql.ts'

type Row = CardRow & { category_name: string; returnable: boolean; small: number; true_size: number; large: number; summary: ReviewSummary | null }

/** `keys`: product ids or slugs. Unknown or unlisted ones are left out. */
export async function loadCompare(sql: NeonQueryFunction<false, false>, keys: string[]): Promise<CompareItem[]> {
  if (!keys.length) return []
  const rows = (await sql.query(
    `WITH ${CARD_CTES},
       f AS (SELECT product_id, count(*) FILTER (WHERE fit = 'runs_small')::int AS small, count(*) FILTER (WHERE fit = 'true_to_size')::int AS true_size,
               count(*) FILTER (WHERE fit = 'runs_large')::int AS large FROM reviews WHERE product_id IN (SELECT id FROM products WHERE id = ANY($1) OR slug = ANY($1)) GROUP BY product_id)
     SELECT ${CARD_COLUMNS}, c.name AS category_name, c.returnable, coalesce(f.small, 0) AS small, coalesce(f.true_size, 0) AS true_size, coalesce(f.large, 0) AS large, rs.summary
     ${CARD_JOINS} JOIN categories c ON c.id = p.category_id LEFT JOIN f ON f.product_id = p.id LEFT JOIN review_summaries rs ON rs.product_id = p.id
     WHERE (p.id = ANY($1) OR p.slug = ANY($1)) AND p.listed`,
    [keys],
  )) as Row[]
  const at = (r: Row) => Math.min(...[keys.indexOf(r.id), keys.indexOf(r.slug)].filter((i) => i >= 0))
  return rows.sort((a, b) => at(a) - at(b)).map((r) => {
    const lean = fitLean({ runs_small: r.small, true_to_size: r.true_size, runs_large: r.large })
    return {
      ...toCard(r), categoryName: r.category_name, returnable: r.returnable,
      fit: lean === 'small' ? 'Runs small' : lean === 'large' ? 'Runs large' : lean === 'true' ? 'True to size' : null,
      says: r.summary ? { line: r.summary.line, pros: r.summary.pros, cons: r.summary.cons } : null,
    }
  })
}
