-- Marketplace: people open shops and list products; anyone can report an uploaded photo.

-- New shops and listings get numbers after the generated ones (S001-S009, P0001-P0240).
CREATE SEQUENCE seller_number_seq START 101;
CREATE SEQUENCE product_number_seq START 10001;

ALTER TABLE products ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();
-- hidden: admin took it down. paused: the seller took it off sale themselves.
ALTER TABLE products ADD COLUMN paused boolean NOT NULL DEFAULT false;

-- One report per person per photo; three reports hide it until admin looks.
CREATE TABLE upload_reports (
  upload_id   text NOT NULL REFERENCES uploads(id) ON DELETE CASCADE,
  user_id     text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reason      text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (upload_id, user_id)
);

CREATE INDEX uploads_user_time_idx ON uploads(user_id, created_at);
CREATE INDEX order_items_product_idx ON order_items(product_id);

-- What the shop shows: neither taken down by admin nor paused by the seller.
ALTER TABLE products ADD COLUMN listed boolean GENERATED ALWAYS AS (NOT hidden AND NOT paused) STORED;

-- A variant a seller removed after someone bought it: kept for old orders, never shown or sold.
ALTER TABLE variants ADD COLUMN retired boolean NOT NULL DEFAULT false;
