-- Migration 0003: carts, orders, shipments, delivery, couriers, riders, payments, returns, refunds

CREATE TABLE carts (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  guest_token text UNIQUE,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (user_id IS NOT NULL OR guest_token IS NOT NULL)
);

CREATE TABLE cart_items (
  cart_id    uuid NOT NULL REFERENCES carts(id) ON DELETE CASCADE,
  variant_id uuid NOT NULL REFERENCES product_variants(id) ON DELETE CASCADE,
  qty        int NOT NULL CHECK (qty > 0 AND qty <= 100),
  delivery_method text CHECK (delivery_method IN ('seller_delivery','zahi_rider','courier','pickup')),
  added_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (cart_id, variant_id)
);

CREATE TABLE wishlists (
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, product_id)
);

-- ---------------------------------------------------------------------------
-- Couriers and riders
-- ---------------------------------------------------------------------------
CREATE TABLE courier_providers (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code        text NOT NULL UNIQUE,          -- manual, tcs, leopards, mnp, postex, trax ...
  name        text NOT NULL,
  integration text NOT NULL DEFAULT 'manual' CHECK (integration IN ('manual','api')),
  is_active   boolean NOT NULL DEFAULT true,
  tracking_url_template text,                 -- e.g. https://.../track?cn={tracking}
  cod_supported boolean NOT NULL DEFAULT true,
  account_owner text NOT NULL DEFAULT 'platform' CHECK (account_owner IN ('platform','seller'))
);

-- Weight-band shipping rates; dest_city_id NULL = any serviceable destination
CREATE TABLE courier_rates (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_id    uuid NOT NULL REFERENCES courier_providers(id) ON DELETE CASCADE,
  origin_city_id uuid REFERENCES cities(id),
  dest_city_id   uuid REFERENCES cities(id),
  max_weight_grams int NOT NULL CHECK (max_weight_grams > 0),
  charge         bigint NOT NULL CHECK (charge >= 0),       -- charged to customer
  cost           bigint NOT NULL DEFAULT 0 CHECK (cost >= 0), -- charged by courier
  cod_allowed    boolean NOT NULL DEFAULT true,
  est_days_min   int NOT NULL DEFAULT 2,
  est_days_max   int NOT NULL DEFAULT 5,
  is_active      boolean NOT NULL DEFAULT true
);
CREATE INDEX courier_rates_lookup ON courier_rates(provider_id, dest_city_id, max_weight_grams);

CREATE TABLE riders (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL UNIQUE REFERENCES users(id),
  city_id    uuid NOT NULL REFERENCES cities(id),
  status     text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','active','suspended')),
  is_available boolean NOT NULL DEFAULT false,
  vehicle    text,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------------
-- Orders: parent order -> seller sub-orders -> items; shipments per sub-order
-- ---------------------------------------------------------------------------
CREATE TABLE orders (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_number    text NOT NULL UNIQUE,
  customer_id     uuid REFERENCES users(id),
  guest_contact   jsonb,
  idempotency_key text NOT NULL,
  address_snapshot jsonb NOT NULL,
  dest_city_id    uuid NOT NULL REFERENCES cities(id),
  dest_area_id    uuid REFERENCES areas(id),
  payment_method  text NOT NULL CHECK (payment_method IN ('cod','bank_transfer','pay_at_pickup','jazzcash','easypaisa','card')),
  items_total     bigint NOT NULL CHECK (items_total >= 0),
  shipping_total  bigint NOT NULL CHECK (shipping_total >= 0),
  discount_total  bigint NOT NULL DEFAULT 0 CHECK (discount_total >= 0),
  tax_total       bigint NOT NULL DEFAULT 0 CHECK (tax_total >= 0),
  grand_total     bigint NOT NULL CHECK (grand_total >= 0),
  coupon_code     text,
  status          text NOT NULL DEFAULT 'placed' CHECK (status IN ('placed','in_progress','completed','cancelled','partially_cancelled')),
  placed_at       timestamptz NOT NULL DEFAULT now(),
  CHECK (customer_id IS NOT NULL OR guest_contact IS NOT NULL),
  CHECK (grand_total = items_total + shipping_total + tax_total - discount_total)
);
CREATE UNIQUE INDEX orders_idem ON orders(coalesce(customer_id::text, guest_contact->>'phone'), idempotency_key);
CREATE INDEX orders_customer_idx ON orders(customer_id, placed_at DESC);

CREATE TABLE seller_orders (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id        uuid NOT NULL REFERENCES orders(id),
  sub_number      text NOT NULL UNIQUE,
  seller_id       uuid NOT NULL REFERENCES sellers(id),
  store_id        uuid NOT NULL REFERENCES stores(id),
  origin_city_id  uuid NOT NULL REFERENCES cities(id),
  delivery_method text NOT NULL CHECK (delivery_method IN ('seller_delivery','zahi_rider','courier','pickup')),
  status          text NOT NULL DEFAULT 'pending',
  items_total     bigint NOT NULL CHECK (items_total >= 0),
  shipping_charge bigint NOT NULL CHECK (shipping_charge >= 0),
  seller_discount bigint NOT NULL DEFAULT 0 CHECK (seller_discount >= 0),
  platform_discount bigint NOT NULL DEFAULT 0 CHECK (platform_discount >= 0),
  commission_total bigint NOT NULL DEFAULT 0 CHECK (commission_total >= 0),
  cod_amount      bigint NOT NULL DEFAULT 0 CHECK (cod_amount >= 0),
  cod_collector   text CHECK (cod_collector IN ('seller','rider','courier','platform')),
  pickup_code_hash text,
  delivery_otp_hash text,
  status_changed_at timestamptz NOT NULL DEFAULT now(),
  created_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT seller_orders_status_chk CHECK (status IN ('pending','confirmed','preparing','ready_for_pickup',
    'assigned_for_delivery','shipped','out_for_delivery','delivered','completed','cancelled','delivery_failed',
    'return_requested','returned','refund_pending','refunded'))
);
CREATE INDEX seller_orders_seller_idx ON seller_orders(seller_id, status, created_at DESC);
CREATE INDEX seller_orders_order_idx ON seller_orders(order_id);
CREATE INDEX seller_orders_city_idx ON seller_orders(origin_city_id, status);

CREATE TABLE order_items (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_order_id uuid NOT NULL REFERENCES seller_orders(id),
  product_id      uuid NOT NULL REFERENCES products(id),
  variant_id      uuid NOT NULL REFERENCES product_variants(id),
  -- immutable order-time snapshot
  title_snapshot  text NOT NULL,
  options_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  sku_snapshot    text NOT NULL,
  unit_price      bigint NOT NULL CHECK (unit_price > 0),
  qty             int NOT NULL CHECK (qty > 0),
  line_total      bigint NOT NULL CHECK (line_total >= 0),
  discount_amount bigint NOT NULL DEFAULT 0 CHECK (discount_amount >= 0),
  commission_rule_id uuid,
  commission_type text NOT NULL DEFAULT 'percentage',
  commission_rate_bps int NOT NULL DEFAULT 0,
  commission_amount bigint NOT NULL DEFAULT 0 CHECK (commission_amount >= 0),
  cancelled_qty   int NOT NULL DEFAULT 0 CHECK (cancelled_qty >= 0),
  returned_qty    int NOT NULL DEFAULT 0 CHECK (returned_qty >= 0),
  refunded_amount bigint NOT NULL DEFAULT 0 CHECK (refunded_amount >= 0),
  CHECK (cancelled_qty + returned_qty <= qty),
  CHECK (line_total = unit_price * qty)
);
CREATE INDEX order_items_so_idx ON order_items(seller_order_id);

ALTER TABLE inventory_reservations ADD CONSTRAINT inv_res_item_fk
  FOREIGN KEY (order_item_id) REFERENCES order_items(id);

-- snapshot columns may never change after insert
CREATE OR REPLACE FUNCTION zb_order_items_immutable() RETURNS trigger AS $$
BEGIN
  IF NEW.unit_price <> OLD.unit_price OR NEW.qty <> OLD.qty OR NEW.title_snapshot <> OLD.title_snapshot
     OR NEW.commission_rate_bps <> OLD.commission_rate_bps OR NEW.commission_amount <> OLD.commission_amount
     OR NEW.line_total <> OLD.line_total OR NEW.sku_snapshot <> OLD.sku_snapshot THEN
    RAISE EXCEPTION 'order item snapshot fields are immutable' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END; $$ LANGUAGE plpgsql;
CREATE TRIGGER order_items_immutable BEFORE UPDATE ON order_items FOR EACH ROW EXECUTE FUNCTION zb_order_items_immutable();
CREATE TRIGGER order_items_no_delete BEFORE DELETE ON order_items FOR EACH ROW EXECUTE FUNCTION zb_forbid_mutation();

CREATE TABLE order_events (
  id              bigserial PRIMARY KEY,
  order_id        uuid NOT NULL REFERENCES orders(id),
  seller_order_id uuid REFERENCES seller_orders(id),
  from_status     text,
  to_status       text,
  event           text NOT NULL,
  note            text,
  actor_id        uuid,
  actor_role      text,
  created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX order_events_order_idx ON order_events(order_id, created_at);
CREATE TRIGGER order_events_append_only BEFORE UPDATE OR DELETE ON order_events
  FOR EACH ROW EXECUTE FUNCTION zb_forbid_mutation();

CREATE TABLE shipments (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_order_id uuid NOT NULL REFERENCES seller_orders(id),
  method          text NOT NULL CHECK (method IN ('seller_delivery','zahi_rider','courier','pickup')),
  status          text NOT NULL DEFAULT 'pending'
                  CHECK (status IN ('pending','assigned','picked_up','in_transit','out_for_delivery','delivered',
                                    'failed','returned_to_origin','cancelled')),
  cod_amount      bigint NOT NULL DEFAULT 0 CHECK (cod_amount >= 0),
  courier_provider_id uuid REFERENCES courier_providers(id),
  tracking_number text,
  courier_cost    bigint NOT NULL DEFAULT 0 CHECK (courier_cost >= 0),
  weight_grams    int,
  failed_reason   text,
  delivered_at    timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX shipments_so_idx ON shipments(seller_order_id);
CREATE UNIQUE INDEX shipments_tracking_uniq ON shipments(courier_provider_id, tracking_number) WHERE tracking_number IS NOT NULL;

CREATE TABLE delivery_assignments (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shipment_id  uuid NOT NULL REFERENCES shipments(id),
  assignee_type text NOT NULL CHECK (assignee_type IN ('seller_staff','rider')),
  assignee_user_id uuid NOT NULL REFERENCES users(id),
  status       text NOT NULL DEFAULT 'assigned'
               CHECK (status IN ('assigned','picked_up','out_for_delivery','delivered','failed','returned','reassigned')),
  failed_reason text,
  assigned_by  uuid REFERENCES users(id),
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX delivery_assign_user_idx ON delivery_assignments(assignee_user_id, status);

CREATE TABLE delivery_confirmations (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shipment_id  uuid NOT NULL UNIQUE REFERENCES shipments(id),
  method       text NOT NULL CHECK (method IN ('otp','pickup_code','courier_status','admin_override')),
  confirmed_by uuid REFERENCES users(id),
  cash_collected bigint NOT NULL DEFAULT 0 CHECK (cash_collected >= 0),
  confirmed_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE courier_bookings (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shipment_id  uuid NOT NULL UNIQUE REFERENCES shipments(id),
  provider_id  uuid NOT NULL REFERENCES courier_providers(id),
  booked_by    uuid REFERENCES users(id),
  booking_ref  text,
  label_key    text,
  status_history jsonb NOT NULL DEFAULT '[]'::jsonb,
  cod_remitted bigint NOT NULL DEFAULT 0 CHECK (cod_remitted >= 0),
  reconciled_at timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE rider_cash_handovers (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  rider_id    uuid NOT NULL REFERENCES riders(id),
  amount      bigint NOT NULL CHECK (amount > 0),
  received_by uuid NOT NULL REFERENCES users(id),
  ledger_txn_id uuid,
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------------
-- Payments
-- ---------------------------------------------------------------------------
CREATE TABLE payments (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id     uuid NOT NULL REFERENCES orders(id),
  seller_order_id uuid REFERENCES seller_orders(id),
  method       text NOT NULL,
  amount       bigint NOT NULL CHECK (amount >= 0),
  status       text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','awaiting_verification','paid','failed','refunded','cancelled')),
  provider_ref text,
  proof_key    text,
  verified_by  uuid REFERENCES users(id),
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX payments_order_idx ON payments(order_id);

CREATE TABLE payment_webhook_events (
  provider    text NOT NULL,
  event_id    text NOT NULL,
  payload     jsonb NOT NULL,
  signature_ok boolean NOT NULL,
  processed_at timestamptz,
  received_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (provider, event_id)
);

-- ---------------------------------------------------------------------------
-- Returns and refunds
-- ---------------------------------------------------------------------------
CREATE TABLE return_requests (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_order_id uuid NOT NULL REFERENCES seller_orders(id),
  customer_id     uuid REFERENCES users(id),
  reason          text NOT NULL,
  details         text,
  image_keys      text[] NOT NULL DEFAULT ARRAY[]::text[],
  resolution      text NOT NULL DEFAULT 'refund' CHECK (resolution IN ('refund','replacement')),
  status          text NOT NULL DEFAULT 'requested'
                  CHECK (status IN ('requested','seller_accepted','seller_rejected','support_review','approved','rejected',
                                    'pickup_scheduled','received','refunded','replaced','closed')),
  seller_response text,
  support_note    text,
  return_method   text CHECK (return_method IN ('local','courier_reverse','store_dropoff')),
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE return_items (
  return_id     uuid NOT NULL REFERENCES return_requests(id) ON DELETE CASCADE,
  order_item_id uuid NOT NULL REFERENCES order_items(id),
  qty           int NOT NULL CHECK (qty > 0),
  restock       boolean NOT NULL DEFAULT true,
  PRIMARY KEY (return_id, order_item_id)
);

CREATE TABLE refunds (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_order_id uuid NOT NULL REFERENCES seller_orders(id),
  return_id       uuid REFERENCES return_requests(id),
  amount          bigint NOT NULL CHECK (amount > 0),
  commission_reversed bigint NOT NULL DEFAULT 0 CHECK (commission_reversed >= 0),
  method          text NOT NULL DEFAULT 'manual' CHECK (method IN ('manual','bank_transfer','jazzcash','easypaisa','card','store_credit','cash')),
  funded_by       text NOT NULL DEFAULT 'seller' CHECK (funded_by IN ('seller','platform')),
  status          text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','paid','rejected')),
  idempotency_key text NOT NULL UNIQUE,
  approved_by     uuid REFERENCES users(id),
  ledger_txn_id   uuid,
  created_at      timestamptz NOT NULL DEFAULT now()
);
