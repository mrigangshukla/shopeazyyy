-- Marketplace sellers, product photo galleries and customer image uploads.

CREATE TABLE sellers (
  id           text PRIMARY KEY,            -- e.g. 'S001'
  user_id      text UNIQUE REFERENCES users(id) ON DELETE CASCADE, -- null for generated seed shops
  slug         text NOT NULL UNIQUE,
  name         text NOT NULL,
  city         text NOT NULL,
  description  text NOT NULL,
  logo         text,
  rating       numeric(2,1),
  is_seed      boolean NOT NULL DEFAULT false,
  created_at   timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE products ADD COLUMN seller_id text REFERENCES sellers(id) ON DELETE CASCADE;
ALTER TABLE products ADD COLUMN hidden boolean NOT NULL DEFAULT false;  -- admin can hide a listing
ALTER TABLE products ADD COLUMN images text[] NOT NULL DEFAULT '{}';   -- extra gallery photos
CREATE INDEX products_seller_idx ON products(seller_id);

ALTER TABLE users ADD COLUMN avatar text;

-- Every image a person uploads (listings, reviews, avatars, chat, return proof).
CREATE TABLE uploads (
  id           text PRIMARY KEY,
  user_id      text REFERENCES users(id) ON DELETE CASCADE,
  kind         text NOT NULL,               -- 'listing' | 'review' | 'avatar' | 'chat' | 'return_proof' | 'seller_logo'
  ref_id       text,                        -- product / review / message / order item it belongs to
  public_id    text NOT NULL UNIQUE,        -- Cloudinary public id, used to delete it
  url          text NOT NULL,
  bytes        int,
  reports      int NOT NULL DEFAULT 0,
  hidden       boolean NOT NULL DEFAULT false,
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX uploads_user_idx ON uploads(user_id);
CREATE INDEX uploads_ref_idx ON uploads(kind, ref_id);

ALTER TABLE reviews ADD COLUMN images text[] NOT NULL DEFAULT '{}';
