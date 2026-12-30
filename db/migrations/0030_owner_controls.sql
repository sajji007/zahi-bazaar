-- Migration 0030: what the owner controls himself in Admin: where shops send commission, pay and cash limit of riders,
-- announced commission changes, his corrections of a listing, and the running costs of the marketplace.
CREATE TABLE IF NOT EXISTS payment_accounts (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind        text NOT NULL CHECK (kind IN ('jazzcash','easypaisa','bank_transfer')),
  holder_name text NOT NULL,
  account_no  text NOT NULL,
  bank_name   text,
  note        text,
  is_active   boolean NOT NULL DEFAULT false,
  created_by  uuid REFERENCES users(id),
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  deleted_at  timestamptz
);

ALTER TABLE riders ADD COLUMN IF NOT EXISTS pay_per_delivery bigint CHECK (pay_per_delivery >= 0);
ALTER TABLE riders ADD COLUMN IF NOT EXISTS cash_limit bigint CHECK (cash_limit >= 0);
CREATE TABLE IF NOT EXISTS rider_payouts (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  rider_id        uuid NOT NULL REFERENCES riders(id),
  amount          bigint NOT NULL CHECK (amount > 0),
  reference       text,
  request_key     text NOT NULL UNIQUE,
  paid_by         uuid NOT NULL REFERENCES users(id),
  ledger_txn_id   uuid REFERENCES ledger_transactions(id),
  reversed_txn_id uuid REFERENCES ledger_transactions(id),
  created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS rider_payouts_rider_idx ON rider_payouts (rider_id, created_at DESC);

-- a rate that starts later keeps the present one in force until that day; calling it off gives the present one its old end back
ALTER TABLE commission_rules ADD COLUMN IF NOT EXISTS superseded_by uuid REFERENCES commission_rules(id) ON DELETE SET NULL;
ALTER TABLE commission_rules ADD COLUMN IF NOT EXISTS prior_ends_at timestamptz;

CREATE TABLE IF NOT EXISTS product_edits (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id  uuid NOT NULL REFERENCES products(id),
  before      jsonb NOT NULL,
  after       jsonb NOT NULL,
  reason      text NOT NULL,
  edited_by   uuid NOT NULL REFERENCES users(id),
  created_at  timestamptz NOT NULL DEFAULT now(),
  restored_at timestamptz
);
CREATE INDEX IF NOT EXISTS product_edits_product_idx ON product_edits (product_id, created_at DESC);

CREATE TABLE IF NOT EXISTS platform_expenses (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  category        text NOT NULL,
  amount          bigint NOT NULL CHECK (amount > 0),
  spent_on        date NOT NULL,
  note            text,
  request_key     text NOT NULL UNIQUE,
  created_by      uuid NOT NULL REFERENCES users(id),
  ledger_txn_id   uuid REFERENCES ledger_transactions(id),
  reversed_txn_id uuid REFERENCES ledger_transactions(id),
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS platform_expenses_day_idx ON platform_expenses (spent_on DESC);
INSERT INTO financial_accounts (code, name, type, owner_type) VALUES ('platform:operating_expenses', 'Running costs of the marketplace', 'expense', 'platform') ON CONFLICT (code) DO NOTHING;

-- The second person is now a switch of the owner (second_approval, On from the start), checked by the API.
DO $$ DECLARE r record; BEGIN
  FOR r IN SELECT conname FROM pg_constraint WHERE conrelid = 'financial_adjustments'::regclass AND contype = 'c' AND pg_get_constraintdef(oid) LIKE '%approved_by%requested_by%' LOOP
    EXECUTE format('ALTER TABLE financial_adjustments DROP CONSTRAINT %I', r.conname);
  END LOOP;
END $$;

ALTER TABLE payment_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE rider_payouts ENABLE ROW LEVEL SECURITY;
ALTER TABLE product_edits ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform_expenses ENABLE ROW LEVEL SECURITY;
