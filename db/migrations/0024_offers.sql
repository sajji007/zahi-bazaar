-- The owner's list A to T of 26 Dec 2026. Only adds: nothing existing changes its meaning.

-- coupons: collected by a tap, or made by the system for one person
ALTER TABLE coupons
  ADD COLUMN user_id uuid REFERENCES users(id) ON DELETE CASCADE,
  ADD COLUMN is_public boolean NOT NULL DEFAULT false,
  ADD COLUMN source text NOT NULL DEFAULT 'manual' CHECK (source IN ('manual','late','price','friend','bulk')),
  ADD COLUMN source_ref text,
  ADD COLUMN product_id uuid REFERENCES products(id),
  ADD COLUMN min_qty integer CHECK (min_qty > 0);
CREATE UNIQUE INDEX coupons_source_once ON coupons(source, source_ref, user_id) WHERE source <> 'manual';
CREATE INDEX coupons_user_idx ON coupons(user_id) WHERE user_id IS NOT NULL;
CREATE INDEX coupons_product_idx ON coupons(product_id) WHERE product_id IS NOT NULL;
CREATE TABLE collected_coupons (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE, coupon_id uuid NOT NULL REFERENCES coupons(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (user_id, coupon_id));
CREATE INDEX collected_coupons_coupon_idx ON collected_coupons(coupon_id);

-- "any 3 for Rs. X"
CREATE TABLE bundle_deals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), seller_id uuid NOT NULL REFERENCES sellers(id), title text,
  qty integer NOT NULL CHECK (qty BETWEEN 2 AND 20), price bigint NOT NULL CHECK (price > 0),
  is_active boolean NOT NULL DEFAULT true, starts_at timestamptz NOT NULL DEFAULT now(), ends_at timestamptz, created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX bundle_deals_seller_idx ON bundle_deals(seller_id) WHERE is_active;
CREATE TABLE bundle_deal_items (
  deal_id uuid NOT NULL REFERENCES bundle_deals(id) ON DELETE CASCADE, product_id uuid NOT NULL REFERENCES products(id) ON DELETE CASCADE, PRIMARY KEY (deal_id, product_id));
CREATE INDEX bundle_deal_items_product_idx ON bundle_deal_items(product_id);

-- which part of a line's discount the shop itself gave (the rest is Zahi Bazaar's: its coupon, coins)
ALTER TABLE order_items ADD COLUMN seller_discount bigint NOT NULL DEFAULT 0;
UPDATE order_items oi SET seller_discount = LEAST(oi.discount_amount, so.seller_discount) FROM seller_orders so
 WHERE so.id = oi.seller_order_id AND oi.discount_amount > 0 AND so.seller_discount > 0;
ALTER TABLE seller_orders ADD COLUMN coins_used integer NOT NULL DEFAULT 0, ADD COLUMN coins_earned integer NOT NULL DEFAULT 0, ADD COLUMN promised_at timestamptz;
CREATE UNIQUE INDEX loyalty_points_once ON loyalty_points(user_id, reason, ref_id) WHERE ref_id IS NOT NULL;

-- bring a friend
ALTER TABLE users ADD COLUMN referral_code text UNIQUE;
ALTER TABLE referrals ADD COLUMN rewarded_at timestamptz;
CREATE INDEX IF NOT EXISTS referrals_referrer_idx ON referrals(referrer_id);

-- follow a shop, coming sales, price of a wished item
CREATE TABLE store_follows (
  store_id uuid NOT NULL REFERENCES stores(id) ON DELETE CASCADE, user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (store_id, user_id));
CREATE INDEX store_follows_user_idx ON store_follows(user_id);
CREATE TABLE sale_reminders (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE, product_id uuid NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  starts_at timestamptz NOT NULL, sent boolean NOT NULL DEFAULT false, PRIMARY KEY (user_id, product_id, starts_at));
CREATE INDEX sale_reminders_due_idx ON sale_reminders(starts_at) WHERE NOT sent;
CREATE INDEX sale_reminders_product_idx ON sale_reminders(product_id);
ALTER TABLE wishlists ADD COLUMN price_seen bigint;

-- a price for many pieces
CREATE TABLE bulk_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE, seller_id uuid NOT NULL REFERENCES sellers(id),
  product_id uuid NOT NULL REFERENCES products(id), qty integer NOT NULL CHECK (qty BETWEEN 2 AND 1000), need_by date, note text,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','quoted','accepted','declined','closed')),
  unit_price bigint CHECK (unit_price > 0), seller_note text, coupon_id uuid REFERENCES coupons(id), created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX bulk_requests_user_idx ON bulk_requests(user_id);
CREATE INDEX bulk_requests_seller_idx ON bulk_requests(seller_id, status);
CREATE INDEX bulk_requests_product_idx ON bulk_requests(product_id);
CREATE INDEX bulk_requests_coupon_idx ON bulk_requests(coupon_id);
ALTER TABLE cart_items DROP CONSTRAINT IF EXISTS cart_items_qty_check;
ALTER TABLE cart_items ADD CONSTRAINT cart_items_qty_check CHECK (qty > 0 AND qty <= 1000);

-- warranty and PTA; brand, condition and attributes (specifications) were already there
ALTER TABLE products ADD COLUMN warranty_kind text CHECK (warranty_kind IN ('company','shop','none')),
  ADD COLUMN warranty_months integer CHECK (warranty_months BETWEEN 1 AND 240), ADD COLUMN pta text CHECK (pta IN ('approved','not_approved'));
CREATE INDEX IF NOT EXISTS products_brand_idx ON products(brand_id);

ALTER TABLE collected_coupons ENABLE ROW LEVEL SECURITY; ALTER TABLE bundle_deals ENABLE ROW LEVEL SECURITY; ALTER TABLE bundle_deal_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE store_follows ENABLE ROW LEVEL SECURITY; ALTER TABLE sale_reminders ENABLE ROW LEVEL SECURITY; ALTER TABLE bulk_requests ENABLE ROW LEVEL SECURITY;
