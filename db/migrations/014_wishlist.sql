-- v2 part E: wishlist, and alerts in the bell when a wished product comes back in stock or gets cheaper.
-- The alerts come from triggers, so every way stock or price changes (admin restock, cancellations,
-- returns, seller edits, the nightly reset) is covered without each code path remembering to.

CREATE TABLE wishlist (
  user_id      text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  product_id   text NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  price_at_add int  NOT NULL,                 -- rupees: a drop below this is worth telling them
  created_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, product_id)
);
CREATE INDEX wishlist_product_idx ON wishlist(product_id);

-- At most one alert of a kind per product per customer a day.
CREATE INDEX notifications_dedupe_idx ON notifications(user_id, kind, link, created_at DESC);

-- 'FM99,99,99,999' gives Indian grouping: 1,25,000.
CREATE FUNCTION rupees(n int) RETURNS text LANGUAGE sql IMMUTABLE AS $$ SELECT '₹' || to_char(n, 'FM99,99,99,999') $$;

-- Back in stock: before the statement the product had no stock left in any variant, now it has some.
-- Once per statement, not per row: a restock or the nightly reset updates many variants at once,
-- and a row trigger would only see the other variants already restocked.
CREATE FUNCTION wishlist_back_in_stock() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO notifications (user_id, kind, title, link)
  SELECT w.user_id, 'back_in_stock', 'Back in stock: ' || p.name, '/p/' || p.slug
  FROM (
    SELECT v.product_id
    FROM variants v LEFT JOIN old_rows o ON o.id = v.id
    WHERE v.product_id IN (SELECT n.product_id FROM new_rows n JOIN old_rows o ON o.id = n.id WHERE o.stock = 0 AND n.stock > 0)
    GROUP BY v.product_id
    HAVING coalesce(sum(coalesce(o.stock, v.stock)) FILTER (WHERE NOT coalesce(o.retired, v.retired)), 0) = 0  -- sold out before
       AND coalesce(sum(v.stock) FILTER (WHERE NOT v.retired), 0) > 0                                       -- in stock now
  ) back
  JOIN products p ON p.id = back.product_id AND p.listed
  JOIN wishlist w ON w.product_id = p.id
  WHERE NOT EXISTS (SELECT 1 FROM notifications n WHERE n.user_id = w.user_id AND n.kind = 'back_in_stock'
                    AND n.link = '/p/' || p.slug AND n.created_at > now() - interval '1 day');
  RETURN NULL;
END $$;

CREATE TRIGGER variants_back_in_stock AFTER UPDATE ON variants
  REFERENCING OLD TABLE AS old_rows NEW TABLE AS new_rows
  FOR EACH STATEMENT EXECUTE FUNCTION wishlist_back_in_stock();

-- Price drop: cheaper than before, and cheaper than when they wished for it.
CREATE FUNCTION wishlist_price_drop() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO notifications (user_id, kind, title, link)
  SELECT w.user_id, 'price_drop', 'Price drop: ' || NEW.name || ' is now ' || rupees(NEW.price) || ' (was ' || rupees(w.price_at_add) || ')', '/p/' || NEW.slug
  FROM wishlist w
  WHERE w.product_id = NEW.id AND NEW.price < w.price_at_add AND NEW.listed
    AND NOT EXISTS (SELECT 1 FROM notifications n WHERE n.user_id = w.user_id AND n.kind = 'price_drop'
                    AND n.link = '/p/' || NEW.slug AND n.created_at > now() - interval '1 day');
  RETURN NULL;
END $$;

CREATE TRIGGER products_price_drop AFTER UPDATE OF price ON products
  FOR EACH ROW WHEN (NEW.price < OLD.price)
  EXECUTE FUNCTION wishlist_price_drop();
