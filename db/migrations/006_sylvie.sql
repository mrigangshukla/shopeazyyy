-- Sylvie: chat history with tool calls, a log of every reply (which AI answered and why),
-- confirm-before-acting, tickets, cancellations and returns.

-- ---------- conversations and messages ----------
ALTER TABLE conversations
  ADD COLUMN access_hash     text,                          -- guests: SHA-256 of the token their browser keeps
  ADD COLUMN verified_orders text[] NOT NULL DEFAULT '{}',  -- guests: orders proven with order ID + email
  ADD COLUMN updated_at      timestamptz;
ALTER TABLE conversations ALTER COLUMN started_at SET DEFAULT now();

-- roles: 'customer' | 'sylvie' | 'tool' | 'admin'
ALTER TABLE messages
  ADD COLUMN tool_calls   jsonb,   -- sylvie rows that call tools, in OpenAI format (provider extras kept)
  ADD COLUMN tool_call_id text,    -- tool rows: the call this answers
  ADD COLUMN turn_id      bigint;  -- the chat_turn that wrote it
ALTER TABLE messages ALTER COLUMN created_at SET DEFAULT now();

-- One row per customer message: which provider/model answered, every attempt, why it fell back.
CREATE TABLE chat_turns (
  id               bigserial PRIMARY KEY,
  conversation_id  text NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  channel          text NOT NULL,
  provider         text,                         -- who wrote the final reply; null if none could
  model            text,
  attempts         jsonb NOT NULL DEFAULT '[]',  -- [{provider, model, ok, error, ms}]
  fallback_reason  text,                         -- the first failure that made Sylvie switch
  tools            text[] NOT NULL DEFAULT '{}',
  latency_ms       int,
  outcome          text NOT NULL DEFAULT 'pending', -- 'pending' | 'ok' | 'all_failed' | 'error'
  created_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX chat_turns_created_idx ON chat_turns(created_at DESC);
CREATE INDEX chat_turns_conversation_idx ON chat_turns(conversation_id);

-- Every state-changing action Sylvie proposes. It runs only from a later turn than the one that
-- proposed it, i.e. after the customer has replied, so a model can't act without asking.
CREATE TABLE agent_actions (
  id               text PRIMARY KEY,
  conversation_id  text NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  turn_id          bigint NOT NULL,
  kind             text NOT NULL,                -- 'cancel_items' | 'return_item' | 'add_to_cart' | 'create_ticket'
  args             jsonb NOT NULL,
  summary          text NOT NULL,
  status           text NOT NULL DEFAULT 'proposed', -- 'proposed' | 'running' | 'done' | 'failed'
  result           jsonb,
  created_at       timestamptz NOT NULL DEFAULT now(),
  decided_at       timestamptz
);
CREATE INDEX agent_actions_conversation_idx ON agent_actions(conversation_id);

-- Guest identity checks (order ID + email), to slow down guessing.
CREATE TABLE identity_checks (
  ip_hash     text NOT NULL,
  ok          boolean NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX identity_checks_ip_idx ON identity_checks(ip_hash, created_at);

-- ---------- tickets (human handoff) ----------
CREATE SEQUENCE ticket_number_seq START 1001;
CREATE TABLE tickets (
  id               text PRIMARY KEY,             -- 'T-1001'
  user_id          text REFERENCES users(id) ON DELETE CASCADE,
  conversation_id  text REFERENCES conversations(id) ON DELETE SET NULL,
  order_id         text,
  subject          text NOT NULL,
  summary          text NOT NULL,
  priority         text NOT NULL DEFAULT 'normal', -- 'normal' | 'high'
  source           text NOT NULL,                -- 'sylvie' | 'agents_busy'
  status           text NOT NULL DEFAULT 'open', -- 'open' | 'answered' | 'closed'
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX tickets_user_idx ON tickets(user_id);
CREATE INDEX tickets_status_idx ON tickets(status, created_at DESC);

-- ---------- cancellations ----------
-- Cancels some or all active items of an order before it ships, restocks them, and records the
-- refund (prepaid orders only: cash on delivery hasn't been paid yet). Cancelling the last item
-- cancels the order and refunds the delivery fee too. Locks the order row, so two cancels in a
-- row can't both refund. Raises 'already_shipped' or 'nothing_to_cancel'.
CREATE FUNCTION cancel_items(p_order text, p_items text[], p_reason text) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE
  o orders%ROWTYPE;
  n int;
  amount int;
  still_active int;
  refund int := 0;
BEGIN
  SELECT * INTO o FROM orders WHERE id = p_order FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'order_not_found'; END IF;
  IF o.cancelled_at IS NOT NULL OR now() >= o.shipped_at THEN RAISE EXCEPTION 'already_shipped'; END IF;

  WITH c AS (
    UPDATE order_items SET status = 'cancelled', status_at = now(), return_reason = p_reason
    WHERE order_id = p_order AND status = 'active' AND (p_items IS NULL OR id = ANY(p_items))
    RETURNING variant_id, qty, unit_price
  ), s AS (
    UPDATE variants v SET stock = v.stock + x.q
    FROM (SELECT variant_id, sum(qty)::int AS q FROM c GROUP BY variant_id) x
    WHERE v.id = x.variant_id
  )
  SELECT count(*)::int, coalesce(sum(qty * unit_price), 0)::int INTO n, amount FROM c;
  IF n = 0 THEN RAISE EXCEPTION 'nothing_to_cancel'; END IF;

  SELECT count(*)::int INTO still_active FROM order_items WHERE order_id = p_order AND status = 'active';
  IF still_active = 0 THEN
    amount := amount + o.delivery_fee;
    UPDATE orders SET cancelled_at = now(),
      payment_status = CASE WHEN payment_status = 'paid' THEN 'refunded' ELSE payment_status END
    WHERE id = p_order;
  END IF;

  IF o.payment_status = 'paid' THEN
    refund := amount;
    INSERT INTO refunds (id, order_id, item_id, amount, method, status, reason)
    VALUES ('RC-' || p_order || '-' || (SELECT count(*) + 1 FROM refunds WHERE order_id = p_order),
            p_order, CASE WHEN n = 1 AND p_items IS NOT NULL THEN p_items[1] END, amount, 'original', 'pending',
            coalesce(p_reason, 'Cancelled by customer'));
  END IF;

  RETURN jsonb_build_object('cancelled', n, 'refund', refund, 'orderCancelled', still_active = 0);
END;
$$;

-- ---------- returns and refunds, on a fast demo timeline ----------
-- A requested return is "picked up" 3 minutes later: the item is marked returned, restocked and
-- refunded (cash-on-delivery orders to the store wallet). Cancellation refunds show as processed
-- after 5 minutes. Called before order data is read, so no per-minute job is needed. Safe to call
-- concurrently: each row changes state exactly once.
CREATE FUNCTION settle_returns() RETURNS void LANGUAGE plpgsql AS $$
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

  UPDATE refunds SET status = 'processed' WHERE status = 'pending' AND created_at <= now() - interval '5 minutes';
END;
$$;
