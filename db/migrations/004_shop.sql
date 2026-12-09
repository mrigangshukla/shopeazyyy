-- Cart, stock holds during payment, payment attempts, and order numbering.

CREATE TABLE cart_items (
  user_id     text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  variant_id  text NOT NULL REFERENCES variants(id) ON DELETE CASCADE,
  qty         int  NOT NULL CHECK (qty BETWEEN 1 AND 10),
  added_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, variant_id)
);

-- "Proceed to pay" moves stock out of variants.stock into a hold for 10 minutes.
-- Paying converts the hold into an order; failing, cancelling or expiring puts the stock back.
-- Expired holds are released lazily by release_expired_holds() (called before stock is read)
-- and by the nightly reset, so no per-minute job is needed.
CREATE TABLE stock_holds (
  id          bigserial PRIMARY KEY,
  group_id    text NOT NULL,                 -- one checkout = one group
  user_id     text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  variant_id  text NOT NULL REFERENCES variants(id) ON DELETE CASCADE,
  qty         int  NOT NULL CHECK (qty > 0),
  unit_price  int  NOT NULL,                 -- price locked in when the hold was made
  address     jsonb NOT NULL,
  status      text NOT NULL DEFAULT 'active', -- 'active' | 'converted' | 'released' | 'expired'
  expires_at  timestamptz NOT NULL,
  order_id    text,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX stock_holds_group_idx ON stock_holds(group_id);
CREATE INDEX stock_holds_active_idx ON stock_holds(expires_at) WHERE status = 'active';

CREATE TABLE payment_attempts (
  id            text PRIMARY KEY,
  user_id       text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  hold_group    text NOT NULL,
  method        text NOT NULL,              -- 'upi' | 'card' | 'cod'
  amount        int  NOT NULL,
  status        text NOT NULL,              -- 'success' | 'declined' | 'failed_deducted'
  refund_status text,                       -- for failed_deducted: 'auto_refund_initiated'
  order_id      text,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX payment_attempts_user_idx ON payment_attempts(user_id);

CREATE SEQUENCE order_number_seq START 200001;

-- Puts back stock from holds that ran out of time. Safe to call concurrently: each hold row
-- flips from 'active' exactly once.
CREATE FUNCTION release_expired_holds() RETURNS void LANGUAGE sql AS $$
  WITH e AS (
    UPDATE stock_holds SET status = 'expired'
    WHERE status = 'active' AND expires_at <= now()
    RETURNING variant_id, qty
  )
  UPDATE variants v SET stock = v.stock + s.q
  FROM (SELECT variant_id, sum(qty)::int AS q FROM e GROUP BY variant_id) s
  WHERE v.id = s.variant_id;
$$;

-- Releases one checkout's active hold (payment failed or shopper went back).
CREATE FUNCTION release_hold(p_group text, p_user text) RETURNS void LANGUAGE sql AS $$
  WITH r AS (
    UPDATE stock_holds SET status = 'released'
    WHERE group_id = p_group AND user_id = p_user AND status = 'active'
    RETURNING variant_id, qty
  )
  UPDATE variants v SET stock = v.stock + s.q
  FROM (SELECT variant_id, sum(qty)::int AS q FROM r GROUP BY variant_id) s
  WHERE v.id = s.variant_id;
$$;

-- Reserves every line of a checkout or nothing. p_items: [{"variant_id": "...", "qty": 1, "unit_price": 999}].
-- Each UPDATE ... WHERE stock >= qty is atomic per row, so two shoppers can never both get the last unit;
-- if any line is short, the exception rolls back the lines already reserved.
CREATE FUNCTION place_hold(p_group text, p_user text, p_items jsonb, p_address jsonb, p_minutes int) RETURNS timestamptz
LANGUAGE plpgsql AS $$
DECLARE
  item jsonb;
  left_stock int;
  expires timestamptz := now() + make_interval(mins => p_minutes);
BEGIN
  PERFORM release_expired_holds();
  FOR item IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    UPDATE variants SET stock = stock - (item->>'qty')::int
    WHERE id = item->>'variant_id' AND stock >= (item->>'qty')::int;
    IF NOT FOUND THEN
      SELECT stock INTO left_stock FROM variants WHERE id = item->>'variant_id';
      RAISE EXCEPTION 'insufficient_stock:%:%', item->>'variant_id', coalesce(left_stock, 0);
    END IF;
    INSERT INTO stock_holds (group_id, user_id, variant_id, qty, unit_price, address, expires_at)
    VALUES (p_group, p_user, item->>'variant_id', (item->>'qty')::int, (item->>'unit_price')::int, p_address, expires);
  END LOOP;
  RETURN expires;
END;
$$;

-- Marks a checkout's hold as turned into an order; raises if it already expired or was used,
-- which aborts the surrounding transaction so no order is created.
CREATE FUNCTION convert_hold(p_group text, p_user text, p_order text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  UPDATE stock_holds SET status = 'converted', order_id = p_order
  WHERE group_id = p_group AND user_id = p_user AND status = 'active' AND expires_at > now();
  IF NOT FOUND THEN
    RAISE EXCEPTION 'hold_expired';
  END IF;
END;
$$;
