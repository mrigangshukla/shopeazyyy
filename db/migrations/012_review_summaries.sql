-- v2 part B: "Customers say…" on product pages, summarised from reviews by a model
-- (netlify/lib/review-summary-job.ts). Seed products' summaries are also kept in
-- shared/seed/review-summaries.json so a re-seed restores them without spending AI quota.
CREATE TABLE review_summaries (
  product_id    text PRIMARY KEY REFERENCES products(id) ON DELETE CASCADE,
  summary       jsonb NOT NULL,          -- { line, pros[], cons[] } (shared/review-summary.ts)
  review_count  int  NOT NULL,           -- reviews it was made from; more or fewer now → refresh
  model         text NOT NULL,
  updated_at    timestamptz NOT NULL DEFAULT now()
);
