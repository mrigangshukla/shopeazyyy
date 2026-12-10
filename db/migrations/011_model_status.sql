-- Step 9a: models out of free quota are skipped until their quota resets (netlify/lib/ai/quota.ts).
CREATE TABLE model_status (
  provider        text NOT NULL,
  model           text NOT NULL,
  cooling_until   timestamptz NOT NULL,
  updated_at      timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (provider, model)
);
