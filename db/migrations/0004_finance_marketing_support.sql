-- Migration 0004: commission, double-entry ledger, settlements, marketing, reviews, support,
-- notifications, fraud flags, backups, legal pages

-- ---------------------------------------------------------------------------
-- Commission rules. Precedence (highest first), see ARCHITECTURE.md:
--   promotional > seller > category > city > platform default
-- Within the same scope, higher `priority` wins, then the newest rule.
-- ---------------------------------------------------------------------------
CREATE TABLE commission_rules (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  scope       text NOT NULL CHECK (scope IN ('platform','city','category','seller','promotional')),
  city_id     uuid REFERENCES cities(id),
  category_id uuid REFERENCES categories(id),
  seller_id   uuid REFERENCES sellers(id),
  calc_type   text NOT NULL CHECK (calc_type IN ('percentage','fixed')),
  rate_bps    int CHECK (rate_bps IS NULL OR (rate_bps >= 0 AND rate_bps <= 10000)),  -- 1000 = 10%
  fixed_amount bigint CHECK (fixed_amount IS NULL OR fixed_amount >= 0),               -- per unit, paisa
  include_shipping boolean NOT NULL DEFAULT false,
  priority    int NOT NULL DEFAULT 0,
  starts_at   timestamptz,
  ends_at     timestamptz,
  is_active   boolean NOT NULL DEFAULT true,
  note        text,
  created_by  uuid REFERENCES users(id),
  created_at  timestamptz NOT NULL DEFAULT now(),
  CHECK ((calc_type = 'percentage' AND rate_bps IS NOT NULL) OR (calc_type = 'fixed' AND fixed_amount IS NOT NULL)),
  CHECK (scope <> 'city' OR city_id IS NOT NULL),
  CHECK (scope <> 'category' OR category_id IS NOT NULL),
  CHECK (scope <> 'seller' OR seller_id IS NOT NULL)
);

-- ---------------------------------------------------------------------------
-- Double-entry ledger. Every transaction must balance (sum debit = sum credit).
-- Posted entries are immutable; corrections are reversal transactions.
-- ---------------------------------------------------------------------------
CREATE TABLE financial_accounts (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code       text NOT NULL UNIQUE,     -- e.g. platform:commission_revenue, seller:<id>:payable
  name       text NOT NULL,
  type       text NOT NULL CHECK (type IN ('asset','liability','revenue','expense','equity')),
  owner_type text NOT NULL CHECK (owner_type IN ('platform','seller','rider','courier','customer')),
  owner_id   uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE ledger_transactions (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind          text NOT NULL,          -- order_delivered, commission_payment, settlement_payout, refund, reversal, adjustment ...
  ref_type      text,
  ref_id        text,
  memo          text,
  idempotency_key text UNIQUE,
  reversal_of   uuid UNIQUE REFERENCES ledger_transactions(id),
  city_id       uuid REFERENCES cities(id),
  created_by    uuid REFERENCES users(id),
  authorized_by uuid REFERENCES users(id),
  posted_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ledger_txn_ref_idx ON ledger_transactions(ref_type, ref_id);

CREATE TABLE ledger_entries (
  id         bigserial PRIMARY KEY,
  txn_id     uuid NOT NULL REFERENCES ledger_transactions(id),
  account_id uuid NOT NULL REFERENCES financial_accounts(id),
  debit      bigint NOT NULL DEFAULT 0 CHECK (debit >= 0),
  credit     bigint NOT NULL DEFAULT 0 CHECK (credit >= 0),
  CHECK ((debit = 0) <> (credit = 0))
);
CREATE INDEX ledger_entries_account_idx ON ledger_entries(account_id);
CREATE INDEX ledger_entries_txn_idx ON ledger_entries(txn_id);

CREATE TRIGGER ledger_entries_immutable BEFORE UPDATE OR DELETE ON ledger_entries
  FOR EACH ROW EXECUTE FUNCTION zb_forbid_mutation();
CREATE TRIGGER ledger_transactions_immutable BEFORE UPDATE OR DELETE ON ledger_transactions
  FOR EACH ROW EXECUTE FUNCTION zb_forbid_mutation();

-- Balance check runs at COMMIT (deferred) so all entries of a txn can be inserted first.
CREATE OR REPLACE FUNCTION zb_check_txn_balanced() RETURNS trigger AS $$
DECLARE d bigint; c bigint; n int;
BEGIN
  SELECT coalesce(sum(debit),0), coalesce(sum(credit),0), count(*) INTO d, c, n
    FROM ledger_entries WHERE txn_id = NEW.txn_id;
  IF n < 2 OR d <> c THEN
    RAISE EXCEPTION 'ledger transaction % is not balanced (debit %, credit %, entries %)', NEW.txn_id, d, c, n
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NULL;
END; $$ LANGUAGE plpgsql;
CREATE CONSTRAINT TRIGGER ledger_balanced AFTER INSERT ON ledger_entries
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION zb_check_txn_balanced();

CREATE VIEW account_balances AS
  SELECT a.id, a.code, a.type, a.owner_type, a.owner_id,
         coalesce(sum(e.debit),0)::bigint AS total_debit,
         coalesce(sum(e.credit),0)::bigint AS total_credit,
         CASE WHEN a.type IN ('asset','expense')
              THEN coalesce(sum(e.debit),0) - coalesce(sum(e.credit),0)
              ELSE coalesce(sum(e.credit),0) - coalesce(sum(e.debit),0) END::bigint AS balance
    FROM financial_accounts a LEFT JOIN ledger_entries e ON e.account_id = a.id
   GROUP BY a.id;

CREATE TABLE settlements (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_id   uuid NOT NULL REFERENCES sellers(id),
  period_start timestamptz,
  period_end  timestamptz,
  frequency   text NOT NULL DEFAULT 'manual' CHECK (frequency IN ('daily','weekly','manual')),
  payable_before bigint NOT NULL,
  receivable_before bigint NOT NULL,
  netted_amount bigint NOT NULL DEFAULT 0,
  payout_amount bigint NOT NULL DEFAULT 0 CHECK (payout_amount >= 0),
  status      text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','approved','paid','cancelled')),
  payout_reference text,
  ledger_txn_ids uuid[] NOT NULL DEFAULT ARRAY[]::uuid[],
  created_by  uuid REFERENCES users(id),
  approved_by uuid REFERENCES users(id),
  created_at  timestamptz NOT NULL DEFAULT now(),
  paid_at     timestamptz
);

CREATE TABLE commission_payments (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_id   uuid NOT NULL REFERENCES sellers(id),
  amount      bigint NOT NULL CHECK (amount > 0),
  method      text NOT NULL CHECK (method IN ('bank_transfer','jazzcash','easypaisa','cash')),
  reference   text,
  receipt_key text,
  status      text NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted','verified','rejected')),
  verified_by uuid REFERENCES users(id),
  ledger_txn_id uuid REFERENCES ledger_transactions(id),
  note        text,
  created_at  timestamptz NOT NULL DEFAULT now(),
  verified_at timestamptz
);

CREATE TABLE seller_appeals (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_id  uuid NOT NULL REFERENCES sellers(id),
  subject    text NOT NULL,
  message    text NOT NULL,
  status     text NOT NULL DEFAULT 'open' CHECK (status IN ('open','accepted','rejected')),
  response   text,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Approval workflow for manual financial adjustments (maker-checker)
CREATE TABLE financial_adjustments (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_code text NOT NULL,
  counter_account_code text NOT NULL,
  amount       bigint NOT NULL CHECK (amount > 0),
  direction    text NOT NULL CHECK (direction IN ('debit','credit')),
  reason       text NOT NULL,
  status       text NOT NULL DEFAULT 'requested' CHECK (status IN ('requested','approved','rejected')),
  requested_by uuid NOT NULL REFERENCES users(id),
  approved_by  uuid REFERENCES users(id),
  ledger_txn_id uuid REFERENCES ledger_transactions(id),
  created_at   timestamptz NOT NULL DEFAULT now(),
  CHECK (approved_by IS NULL OR approved_by <> requested_by)
);

-- ---------------------------------------------------------------------------
-- Marketing
-- ---------------------------------------------------------------------------
CREATE TABLE coupons (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code          citext NOT NULL UNIQUE,
  funded_by     text NOT NULL CHECK (funded_by IN ('platform','seller')),
  seller_id     uuid REFERENCES sellers(id),
  city_id       uuid REFERENCES cities(id),
  kind          text NOT NULL CHECK (kind IN ('percentage','fixed','free_delivery')),
  value_bps     int CHECK (value_bps IS NULL OR (value_bps > 0 AND value_bps <= 10000)),
  value_amount  bigint CHECK (value_amount IS NULL OR value_amount > 0),
  max_discount  bigint,
  min_order     bigint NOT NULL DEFAULT 0,
  usage_limit   int,
  per_user_limit int NOT NULL DEFAULT 1,
  used_count    int NOT NULL DEFAULT 0,
  is_welcome    boolean NOT NULL DEFAULT false,
  starts_at     timestamptz,
  ends_at       timestamptz,
  is_active     boolean NOT NULL DEFAULT true,
  created_at    timestamptz NOT NULL DEFAULT now(),
  CHECK (funded_by <> 'seller' OR seller_id IS NOT NULL),
  CHECK (usage_limit IS NULL OR used_count <= usage_limit)
);

CREATE TABLE coupon_redemptions (
  id        uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  coupon_id uuid NOT NULL REFERENCES coupons(id),
  user_id   uuid REFERENCES users(id),
  order_id  uuid NOT NULL REFERENCES orders(id),
  amount    bigint NOT NULL CHECK (amount >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (coupon_id, order_id)
);

CREATE TABLE promotions (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind       text NOT NULL CHECK (kind IN ('flash_sale','campaign','featured_store','featured_product','sponsored')),
  city_id    uuid REFERENCES cities(id),
  seller_id  uuid REFERENCES sellers(id),
  product_id uuid REFERENCES products(id),
  variant_id uuid REFERENCES product_variants(id),
  promo_price bigint,
  funded_by  text NOT NULL DEFAULT 'seller' CHECK (funded_by IN ('platform','seller')),
  title_en   text,
  title_ur   text,
  starts_at  timestamptz NOT NULL,
  ends_at    timestamptz NOT NULL,
  is_active  boolean NOT NULL DEFAULT true,
  CHECK (ends_at > starts_at)
);

CREATE TABLE referrals (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  referrer_id uuid NOT NULL REFERENCES users(id),
  referee_id  uuid NOT NULL UNIQUE REFERENCES users(id),
  status      text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','qualified','rewarded','void')),
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE loyalty_points (
  id        bigserial PRIMARY KEY,
  user_id   uuid NOT NULL REFERENCES users(id),
  delta     int NOT NULL,
  reason    text NOT NULL,
  ref_id    text,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------------
-- Reviews
-- ---------------------------------------------------------------------------
CREATE TABLE reviews (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_item_id  uuid NOT NULL UNIQUE REFERENCES order_items(id),   -- one review per purchase
  product_id     uuid NOT NULL REFERENCES products(id),
  seller_id      uuid NOT NULL REFERENCES sellers(id),
  user_id        uuid NOT NULL REFERENCES users(id),
  product_rating smallint NOT NULL CHECK (product_rating BETWEEN 1 AND 5),
  seller_rating  smallint CHECK (seller_rating BETWEEN 1 AND 5),
  delivery_rating smallint CHECK (delivery_rating BETWEEN 1 AND 5),
  body           text,
  image_keys     text[] NOT NULL DEFAULT ARRAY[]::text[],
  is_verified_purchase boolean NOT NULL DEFAULT true,
  status         text NOT NULL DEFAULT 'published' CHECK (status IN ('pending','published','hidden','removed')),
  seller_response text,
  created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX reviews_product_idx ON reviews(product_id, status);

CREATE TABLE review_reports (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  review_id  uuid NOT NULL REFERENCES reviews(id),
  reporter_id uuid NOT NULL REFERENCES users(id),
  reason     text NOT NULL,
  status     text NOT NULL DEFAULT 'open' CHECK (status IN ('open','upheld','dismissed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (review_id, reporter_id)
);

-- ---------------------------------------------------------------------------
-- Support
-- ---------------------------------------------------------------------------
CREATE TABLE support_tickets (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_number text NOT NULL UNIQUE,
  opened_by     uuid NOT NULL REFERENCES users(id),
  category      text NOT NULL CHECK (category IN ('order','seller','delivery','refund','dispute','account','other')),
  order_id      uuid REFERENCES orders(id),
  seller_order_id uuid REFERENCES seller_orders(id),
  city_id       uuid REFERENCES cities(id),
  subject       text NOT NULL,
  priority      text NOT NULL DEFAULT 'normal' CHECK (priority IN ('low','normal','high','urgent')),
  status        text NOT NULL DEFAULT 'open' CHECK (status IN ('open','assigned','waiting_customer','resolved','closed')),
  assigned_to   uuid REFERENCES users(id),
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX tickets_status_idx ON support_tickets(status, priority, created_at);

CREATE TABLE ticket_messages (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id   uuid NOT NULL REFERENCES support_tickets(id) ON DELETE CASCADE,
  author_id   uuid NOT NULL REFERENCES users(id),
  body        text NOT NULL,
  is_internal boolean NOT NULL DEFAULT false,     -- staff-only note, never shown to customer
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------------
-- Notifications
-- ---------------------------------------------------------------------------
CREATE TABLE notifications (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  event      text NOT NULL,
  title      text NOT NULL,
  body       text NOT NULL,
  data       jsonb NOT NULL DEFAULT '{}'::jsonb,
  read_at    timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX notifications_user_idx ON notifications(user_id, created_at DESC);

CREATE TABLE notification_preferences (
  user_id   uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  push      boolean NOT NULL DEFAULT true,
  email     boolean NOT NULL DEFAULT true,
  sms       boolean NOT NULL DEFAULT false,
  whatsapp  boolean NOT NULL DEFAULT false,
  marketing_consent boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE device_tokens (
  id        uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id   uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token     text NOT NULL UNIQUE,
  platform  text NOT NULL CHECK (platform IN ('android','ios','web')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE notification_deliveries (
  id         bigserial PRIMARY KEY,
  notification_id uuid REFERENCES notifications(id) ON DELETE CASCADE,
  channel    text NOT NULL CHECK (channel IN ('push','email','sms','whatsapp')),
  status     text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','sent','failed','skipped')),
  error      text,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------------
-- Fraud flags (human review, never automatic irreversible action)
-- ---------------------------------------------------------------------------
CREATE TABLE fraud_flags (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  rule        text NOT NULL,
  subject_type text NOT NULL,
  subject_id  text NOT NULL,
  severity    text NOT NULL DEFAULT 'medium' CHECK (severity IN ('low','medium','high')),
  detail      jsonb NOT NULL DEFAULT '{}'::jsonb,
  status      text NOT NULL DEFAULT 'open' CHECK (status IN ('open','reviewing','confirmed','dismissed')),
  reviewed_by uuid REFERENCES users(id),
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX fraud_open_idx ON fraud_flags(status, created_at DESC);

-- ---------------------------------------------------------------------------
-- Backups and system health (real results only)
-- ---------------------------------------------------------------------------
CREATE TABLE backup_records (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind          text NOT NULL CHECK (kind IN ('database_daily','database_weekly_full','media_incremental','offline_export','restore_test')),
  status        text NOT NULL CHECK (status IN ('running','succeeded','failed')),
  location      text,
  byte_size     bigint,
  sha256        text,
  encrypted     boolean NOT NULL DEFAULT false,
  integrity_verified boolean NOT NULL DEFAULT false,
  retention_until timestamptz,
  error         text,
  started_at    timestamptz NOT NULL DEFAULT now(),
  finished_at   timestamptz,
  requested_by  uuid REFERENCES users(id)
);
CREATE INDEX backup_kind_idx ON backup_records(kind, started_at DESC);

CREATE TABLE legal_pages (
  slug        text PRIMARY KEY,   -- terms, privacy, seller-agreement, returns, delivery, prohibited, complaints, account-deletion, data-retention
  title_en    text NOT NULL,
  title_ur    text,
  body_en     text NOT NULL,
  body_ur     text,
  is_draft_template boolean NOT NULL DEFAULT true,   -- must be reviewed by owner + lawyer before launch
  version     int NOT NULL DEFAULT 1,
  updated_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE account_deletion_requests (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES users(id),
  reason     text,
  status     text NOT NULL DEFAULT 'requested' CHECK (status IN ('requested','processing','completed','rejected')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE integration_links (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_id  uuid NOT NULL REFERENCES sellers(id) ON DELETE CASCADE,
  product    text NOT NULL CHECK (product IN ('zahi_pos','zahi_distribution_manager','zahi_khata','zahi_business_cloud')),
  scopes     text[] NOT NULL,
  authorized_by uuid NOT NULL REFERENCES users(id),
  token_hash text NOT NULL,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Franchise (disabled until business model is final)
CREATE TABLE franchise_territories (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id uuid NOT NULL REFERENCES users(id),
  city_id     uuid NOT NULL REFERENCES cities(id),
  revenue_share_bps int NOT NULL DEFAULT 0 CHECK (revenue_share_bps BETWEEN 0 AND 10000),
  is_active   boolean NOT NULL DEFAULT false,
  created_at  timestamptz NOT NULL DEFAULT now()
);
