-- Migration 0015: one place that knows today's price (flash sales included), local-only categories, city positions.
CREATE INDEX promotions_variant_idx ON promotions(variant_id) WHERE kind = 'flash_sale' AND is_active;
CREATE INDEX promotions_seller_idx ON promotions(seller_id, kind);

-- What one unit costs right now: the lowest of price, discount price and a running flash sale. Used by lists, product pages and checkout alike.
CREATE FUNCTION zb_unit_price(v uuid, price bigint, sale bigint) RETURNS bigint LANGUAGE sql STABLE AS $$
  SELECT least(coalesce(sale, price), (SELECT min(p.promo_price) FROM promotions p
     WHERE p.variant_id = v AND p.kind = 'flash_sale' AND p.is_active AND p.deleted_at IS NULL AND p.promo_price > 0 AND p.starts_at <= now() AND p.ends_at > now()
       AND (SELECT enabled FROM feature_flags WHERE key = 'flash_sales')))
$$;

-- food, 19-litre water and the like are only delivered inside their own city (Admin → Categories)
ALTER TABLE categories ADD COLUMN local_only boolean NOT NULL DEFAULT false;
UPDATE categories SET local_only = true WHERE slug IN ('food', 'drinking-water');

-- town centres, for the "use my location" button (only where nothing was set)
UPDATE cities SET latitude = 29.5814, longitude = 72.2380 WHERE slug = 'khairpur-tamewali' AND latitude IS NULL;
UPDATE cities SET latitude = 29.3956, longitude = 71.6836 WHERE slug = 'bahawalpur' AND latitude IS NULL;
UPDATE cities SET latitude = 29.6967, longitude = 72.5536 WHERE slug = 'hasilpur' AND latitude IS NULL;
