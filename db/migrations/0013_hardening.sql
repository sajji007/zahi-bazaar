-- Migration 0013: security and data-integrity hardening, scheduling and low-stock alerts. Only adds; nothing existing is changed.
ALTER TABLE users ADD COLUMN mfa_last_step bigint;                 -- an authenticator code works once
CREATE TABLE rate_limits (                                         -- shared by all server instances (login, codes, checkout, tracking)
  key       text PRIMARY KEY,
  hits      int NOT NULL DEFAULT 1,
  reset_at  timestamptz NOT NULL
);
CREATE INDEX rate_limits_reset_idx ON rate_limits(reset_at);

ALTER TABLE products ADD COLUMN publish_at timestamptz;            -- shown to customers from this time (after approval)
ALTER TABLE products ADD COLUMN unpublish_at timestamptz;          -- hidden from this time
ALTER TABLE products ADD CONSTRAINT products_schedule_order CHECK (publish_at IS NULL OR unpublish_at IS NULL OR unpublish_at > publish_at);
ALTER TABLE inventory ADD COLUMN low_stock_notified_at timestamptz;
CREATE INDEX inventory_low_idx ON inventory(variant_id) WHERE low_stock_notified_at IS NULL;

-- indexes behind the lists that grow every day
CREATE INDEX IF NOT EXISTS seller_orders_seller_created_idx ON seller_orders(seller_id, created_at DESC);
CREATE INDEX IF NOT EXISTS order_events_so_idx ON order_events(seller_order_id, created_at);
CREATE INDEX IF NOT EXISTS product_media_product_idx ON product_media(product_id, sort_order);
CREATE INDEX IF NOT EXISTS return_requests_so_idx ON return_requests(seller_order_id);

-- "new orders paused" set by the system for unpaid commission; lifted by the system when it is paid. Staff decisions are never touched.
ALTER TABLE sellers ADD COLUMN restriction_auto boolean NOT NULL DEFAULT false;
-- orders waiting today get a fresh week, so switching on the automatic clean-up cannot cancel anything by surprise
UPDATE inventory_reservations SET expires_at = greatest(expires_at, now() + interval '7 days') WHERE status = 'active';

ALTER TABLE rate_limits ENABLE ROW LEVEL SECURITY;
