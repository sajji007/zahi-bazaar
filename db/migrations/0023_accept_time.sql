-- 1) How long a shop may take to accept an order, per category, in minutes. NULL = the general time from the settings, 0 = no reminder.
ALTER TABLE categories ADD COLUMN accept_minutes integer CHECK (accept_minutes BETWEEN 0 AND 2880);
-- 2) How long an order has been waiting while its shop was open. step: 0 nothing sent, 1 the shop was reminded, 2 the owner was told.
CREATE TABLE order_waits (
  seller_order_id uuid PRIMARY KEY REFERENCES seller_orders(id) ON DELETE CASCADE,
  waited_seconds  integer NOT NULL DEFAULT 0,
  checked_at      timestamptz NOT NULL DEFAULT now(),
  step            smallint NOT NULL DEFAULT 0
);
ALTER TABLE order_waits ENABLE ROW LEVEL SECURITY;
CREATE INDEX seller_orders_pending_idx ON seller_orders(created_at) WHERE status = 'pending';
