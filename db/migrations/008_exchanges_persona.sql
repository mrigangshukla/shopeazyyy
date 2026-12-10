-- Step 7b: exchanges (another size or colour of the same product, same price) and persona updates
-- from finished chats.

-- ---------- exchanges ----------
-- The replacement variant is reserved (stock taken) when the exchange is requested. Like a
-- return, the courier "collects" the old item 3 minutes later: the item becomes 'exchanged' and
-- the old variant goes back into stock.
ALTER TABLE order_items
  ADD COLUMN exchange_variant_id text REFERENCES variants(id),
  ADD COLUMN exchange_label      text;

-- Returns 'ok', 'not_active' (already cancelled, returned or exchanged) or 'sold_out'.
-- One function call is one transaction, so stock and the item change together or not at all.
CREATE FUNCTION request_exchange(p_item text, p_variant text, p_label text, p_reason text) RETURNS text
LANGUAGE plpgsql AS $$
DECLARE q int;
BEGIN
  UPDATE order_items SET status = 'exchange_requested', status_at = now(), return_reason = p_reason,
         exchange_variant_id = p_variant, exchange_label = p_label
  WHERE id = p_item AND status = 'active' RETURNING qty INTO q;
  IF NOT FOUND THEN RETURN 'not_active'; END IF;
  UPDATE variants SET stock = stock - q WHERE id = p_variant AND stock >= q;
  IF NOT FOUND THEN
    UPDATE order_items SET status = 'active', status_at = NULL, return_reason = NULL, exchange_variant_id = NULL, exchange_label = NULL
    WHERE id = p_item;
    RETURN 'sold_out';
  END IF;
  RETURN 'ok';
END;
$$;

-- Same as 006, plus exchanges.
CREATE OR REPLACE FUNCTION settle_returns() RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  WITH r AS (
    UPDATE order_items SET status = 'returned', status_at = now()
    WHERE status = 'return_requested' AND status_at <= now() - interval '3 minutes'
    RETURNING id, order_id, variant_id, qty, unit_price, return_reason
  ), s AS (
    UPDATE variants v SET stock = v.stock + x.q
    FROM (SELECT variant_id, sum(qty)::int AS q FROM r GROUP BY variant_id) x
    WHERE v.id = x.variant_id
  ), f AS (
    INSERT INTO refunds (id, order_id, item_id, amount, method, status, reason)
    SELECT 'RR-' || r.id, r.order_id, r.id, r.unit_price * r.qty,
           CASE WHEN o.payment_method = 'cod' THEN 'wallet' ELSE 'original' END, 'processed',
           coalesce(r.return_reason, 'Returned')
    FROM r JOIN orders o ON o.id = r.order_id
    RETURNING order_id, amount, method
  )
  UPDATE users u SET wallet_balance = u.wallet_balance + x.amount
  FROM (SELECT o.user_id, sum(f.amount)::int AS amount FROM f JOIN orders o ON o.id = f.order_id
        WHERE f.method = 'wallet' GROUP BY o.user_id) x
  WHERE u.id = x.user_id;

  WITH e AS (
    UPDATE order_items SET status = 'exchanged', status_at = now()
    WHERE status = 'exchange_requested' AND status_at <= now() - interval '3 minutes'
    RETURNING variant_id, qty
  )
  UPDATE variants v SET stock = v.stock + x.q
  FROM (SELECT variant_id, sum(qty)::int AS q FROM e GROUP BY variant_id) x
  WHERE v.id = x.variant_id;

  UPDATE refunds SET status = 'processed' WHERE status = 'pending' AND created_at <= now() - interval '5 minutes';
END;
$$;

-- ---------- persona updates ----------
-- persona_at: when this conversation was last read into the customer's persona. A conversation
-- whose updated_at is later (and that has been quiet for 10 minutes) is read again.
ALTER TABLE conversations ADD COLUMN persona_at timestamptz;
-- The seeded past conversations are already reflected in the seeded personas.
UPDATE conversations SET persona_at = coalesce(updated_at, ended_at, started_at) WHERE summary IS NOT NULL;
CREATE INDEX conversations_persona_idx ON conversations(updated_at) WHERE user_id IS NOT NULL;

-- Customers can stop Sylvie learning from their chats ("What Sylvie knows about me").
ALTER TABLE users ADD COLUMN persona_learning boolean NOT NULL DEFAULT true;
