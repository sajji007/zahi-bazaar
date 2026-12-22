-- Migration 0014: the platform-owned store as a real business of its own: suppliers, warehouses, purchase orders, cost of goods,
-- supplier payments and running expenses, all posted to separate ledger accounts. Marketplace sellers are not affected.
ALTER TABLE financial_accounts DROP CONSTRAINT financial_accounts_owner_type_check;
ALTER TABLE financial_accounts ADD CONSTRAINT financial_accounts_owner_type_check
  CHECK (owner_type IN ('platform','seller','rider','courier','customer','supplier'));

CREATE TABLE suppliers (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name        text NOT NULL CHECK (length(name) BETWEEN 2 AND 120),
  phone       text, email text, address text, note text,
  is_active   boolean NOT NULL DEFAULT true,
  created_by  uuid REFERENCES users(id),
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX suppliers_name_idx ON suppliers (lower(name)) WHERE is_active;

CREATE TABLE warehouses (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name        text NOT NULL,
  address     text,
  is_default  boolean NOT NULL DEFAULT false,
  is_active   boolean NOT NULL DEFAULT true,
  created_at  timestamptz NOT NULL DEFAULT now(),
  CHECK (NOT is_default OR is_active)
);
CREATE UNIQUE INDEX warehouses_one_default ON warehouses ((true)) WHERE is_default;
CREATE UNIQUE INDEX warehouses_name_idx ON warehouses (lower(name));

-- where the Official Store's stock lies; the sum over warehouses always equals inventory.on_hand
CREATE TABLE warehouse_stock (
  warehouse_id uuid NOT NULL REFERENCES warehouses(id),
  variant_id   uuid NOT NULL REFERENCES product_variants(id) ON DELETE CASCADE,
  qty          int NOT NULL DEFAULT 0 CHECK (qty >= 0),
  PRIMARY KEY (warehouse_id, variant_id)
);
CREATE INDEX warehouse_stock_variant_idx ON warehouse_stock(variant_id);

-- what the stock on hand cost (moving average = total_value / qty)
CREATE TABLE variant_costs (
  variant_id   uuid PRIMARY KEY REFERENCES product_variants(id) ON DELETE CASCADE,
  qty          int NOT NULL DEFAULT 0 CHECK (qty >= 0),
  total_value  bigint NOT NULL DEFAULT 0 CHECK (total_value >= 0),
  last_unit_cost bigint,
  updated_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE purchase_orders (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  po_number    text NOT NULL UNIQUE,
  supplier_id  uuid NOT NULL REFERENCES suppliers(id),
  warehouse_id uuid NOT NULL REFERENCES warehouses(id),
  status       text NOT NULL DEFAULT 'ordered' CHECK (status IN ('ordered','partially_received','received','cancelled')),
  expected_on  date,
  note         text,
  created_by   uuid REFERENCES users(id),
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX purchase_orders_supplier_idx ON purchase_orders(supplier_id, created_at DESC);
CREATE TABLE purchase_order_items (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  po_id        uuid NOT NULL REFERENCES purchase_orders(id) ON DELETE CASCADE,
  variant_id   uuid NOT NULL REFERENCES product_variants(id),
  qty          int NOT NULL CHECK (qty > 0),
  received_qty int NOT NULL DEFAULT 0 CHECK (received_qty >= 0),
  returned_qty int NOT NULL DEFAULT 0 CHECK (returned_qty >= 0),
  unit_cost    bigint NOT NULL CHECK (unit_cost >= 0),
  CHECK (received_qty <= qty), CHECK (returned_qty <= received_qty),
  UNIQUE (po_id, variant_id)
);

-- every movement of goods between supplier, warehouses and bin; append only
CREATE TABLE official_stock_events (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind         text NOT NULL CHECK (kind IN ('receipt','purchase_return','transfer','damage','count_up','count_down')),
  po_id        uuid REFERENCES purchase_orders(id),
  variant_id   uuid NOT NULL REFERENCES product_variants(id),
  warehouse_id uuid NOT NULL REFERENCES warehouses(id),
  to_warehouse_id uuid REFERENCES warehouses(id),
  qty          int NOT NULL CHECK (qty > 0),
  value        bigint NOT NULL DEFAULT 0,
  reason       text,
  request_key  text,                          -- the same button press can never be counted twice
  created_by   uuid REFERENCES users(id),
  created_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (request_key, variant_id)
);
CREATE INDEX official_stock_events_variant_idx ON official_stock_events(variant_id, created_at DESC);
CREATE TRIGGER official_stock_events_append_only BEFORE UPDATE OR DELETE ON official_stock_events FOR EACH ROW EXECUTE FUNCTION zb_forbid_mutation();

CREATE TABLE supplier_payments (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  supplier_id   uuid NOT NULL REFERENCES suppliers(id),
  amount        bigint NOT NULL CHECK (amount > 0),
  method        text NOT NULL CHECK (method IN ('cash','bank_transfer','jazzcash','easypaisa','cheque')),
  reference     text,
  request_key   text NOT NULL UNIQUE,
  ledger_txn_id uuid REFERENCES ledger_transactions(id),
  created_by    uuid REFERENCES users(id),
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE official_expenses (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  category      text NOT NULL CHECK (category IN ('rent','salaries','packing','transport','utilities','marketing','repairs','other')),
  amount        bigint NOT NULL CHECK (amount > 0),
  note          text,
  request_key   text NOT NULL UNIQUE,
  ledger_txn_id uuid REFERENCES ledger_transactions(id),
  reversed_txn_id uuid REFERENCES ledger_transactions(id),
  created_by    uuid REFERENCES users(id),
  created_at    timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE order_items ADD COLUMN cost_total bigint;             -- Official Store items: what the delivered units had cost

DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['suppliers','warehouses','warehouse_stock','variant_costs','purchase_orders','purchase_order_items','official_stock_events','supplier_payments','official_expenses'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
  END LOOP;
END $$;
