-- Core store schema: catalogue, customers, orders, reviews, personas, conversations.

CREATE TABLE categories (
  id          text PRIMARY KEY,           -- e.g. 'mens'
  name        text NOT NULL,
  returnable  boolean NOT NULL DEFAULT true,
  sort_order  int NOT NULL DEFAULT 0
);

CREATE TABLE products (
  id           text PRIMARY KEY,          -- e.g. 'P0001'
  slug         text NOT NULL UNIQUE,
  name         text NOT NULL,
  category_id  text NOT NULL REFERENCES categories(id),
  type         text NOT NULL,             -- product type, e.g. 'Hoodie'
  brand        text NOT NULL,
  description  text NOT NULL,
  mrp          int  NOT NULL,             -- rupees
  price        int  NOT NULL,             -- rupees, sale price
  image        text NOT NULL,
  tags         text[] NOT NULL DEFAULT '{}',
  option_label text,                      -- label for variants.option, e.g. 'Storage'
  sales_count  int  NOT NULL DEFAULT 0,
  created_at   timestamptz NOT NULL DEFAULT now(),
  CHECK (price > 0 AND price <= mrp)
);
CREATE INDEX products_category_idx ON products(category_id);

CREATE TABLE variants (
  id          text PRIMARY KEY,           -- e.g. 'P0001-BLK-M'
  product_id  text NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  color       text,
  size        text,
  option      text,                       -- storage / capacity / shade / format
  price_delta int  NOT NULL DEFAULT 0,    -- added to product price
  stock       int  NOT NULL,
  base_stock  int  NOT NULL,              -- nightly reset restores stock to this
  CHECK (stock >= 0)
);
CREATE INDEX variants_product_idx ON variants(product_id);

CREATE TABLE users (
  id                text PRIMARY KEY,     -- e.g. 'U0001'
  username          text NOT NULL UNIQUE,
  email             text NOT NULL UNIQUE,
  password_hash     text NOT NULL,
  name              text,
  phone             text,
  email_verified_at timestamptz,
  wallet_balance    int NOT NULL DEFAULT 0,
  is_demo           boolean NOT NULL DEFAULT false,  -- public demo login
  is_seed           boolean NOT NULL DEFAULT false,  -- generated customer
  created_at        timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE addresses (
  id          text PRIMARY KEY,
  user_id     text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  full_name   text NOT NULL,
  phone       text NOT NULL,
  line1       text NOT NULL,
  line2       text,
  city        text NOT NULL,
  state       text NOT NULL,
  pincode     text NOT NULL,
  is_default  boolean NOT NULL DEFAULT false
);
CREATE INDEX addresses_user_idx ON addresses(user_id);

-- Status is derived from the timestamps (see shared/orders.ts), so no cron is needed.
CREATE TABLE orders (
  id                  text PRIMARY KEY,   -- e.g. 'SEZ-100001'
  user_id             text REFERENCES users(id) ON DELETE CASCADE,
  email               text NOT NULL,      -- used for order ID + email support checks
  address             jsonb NOT NULL,     -- snapshot of the delivery address
  payment_method      text NOT NULL,      -- 'upi' | 'card' | 'cod'
  payment_status      text NOT NULL,      -- 'paid' | 'failed' | 'refunded' | 'cod_pending' | 'cod_paid'
  subtotal            int NOT NULL,
  delivery_fee        int NOT NULL,
  total               int NOT NULL,
  courier             text NOT NULL,
  tracking_number     text NOT NULL,
  placed_at           timestamptz NOT NULL,
  shipped_at          timestamptz NOT NULL,
  out_for_delivery_at timestamptz NOT NULL,
  delivered_at        timestamptz NOT NULL,
  cancelled_at        timestamptz,
  is_seed             boolean NOT NULL DEFAULT false
);
CREATE INDEX orders_user_idx ON orders(user_id);

CREATE TABLE order_items (
  id             text PRIMARY KEY,
  order_id       text NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id     text NOT NULL REFERENCES products(id),
  variant_id     text NOT NULL REFERENCES variants(id),
  name           text NOT NULL,
  variant_label  text NOT NULL,
  qty            int  NOT NULL CHECK (qty > 0),
  unit_price     int  NOT NULL,
  status         text NOT NULL DEFAULT 'active', -- 'active' | 'cancelled' | 'return_requested' | 'returned' | 'exchange_requested' | 'exchanged'
  status_at      timestamptz,
  return_reason  text
);
CREATE INDEX order_items_order_idx ON order_items(order_id);

CREATE TABLE refunds (
  id          text PRIMARY KEY,
  order_id    text NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  item_id     text REFERENCES order_items(id) ON DELETE CASCADE,
  amount      int  NOT NULL,
  method      text NOT NULL,              -- 'original' | 'wallet'
  status      text NOT NULL,              -- 'pending' | 'processed'
  reason      text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX refunds_order_idx ON refunds(order_id);

CREATE TABLE reviews (
  id           text PRIMARY KEY,
  product_id   text NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  user_id      text REFERENCES users(id) ON DELETE SET NULL,
  author_name  text NOT NULL,
  rating       int  NOT NULL CHECK (rating BETWEEN 1 AND 5),
  title        text NOT NULL,
  body         text NOT NULL,
  fit          text,                      -- 'runs_small' | 'true_to_size' | 'runs_large'
  verified     boolean NOT NULL DEFAULT true,
  created_at   timestamptz NOT NULL,
  UNIQUE (product_id, user_id)
);
CREATE INDEX reviews_product_idx ON reviews(product_id);

CREATE TABLE personas (
  user_id     text PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  data        jsonb NOT NULL,
  updated_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE conversations (
  id          text PRIMARY KEY,
  user_id     text REFERENCES users(id) ON DELETE CASCADE,
  channel     text NOT NULL,              -- 'chat' | 'voice' | 'search'
  topic       text,
  summary     text,
  started_at  timestamptz NOT NULL,
  ended_at    timestamptz
);
CREATE INDEX conversations_user_idx ON conversations(user_id);

CREATE TABLE messages (
  id               bigserial PRIMARY KEY,
  conversation_id  text NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  role             text NOT NULL,         -- 'customer' | 'sylvie' | 'admin'
  content          text NOT NULL,
  provider         text,
  model            text,
  created_at       timestamptz NOT NULL
);
CREATE INDEX messages_conversation_idx ON messages(conversation_id);
