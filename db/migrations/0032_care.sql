-- Wrong delivery codes are counted, customers can ask to be told when an item is back, and staff can look after reviews.
CREATE TABLE delivery_code_tries (
  seller_order_id uuid PRIMARY KEY REFERENCES seller_orders(id) ON DELETE CASCADE,
  tries integer NOT NULL DEFAULT 1 CHECK (tries >= 0), last_at timestamptz NOT NULL DEFAULT now());
ALTER TABLE delivery_code_tries ENABLE ROW LEVEL SECURITY;

CREATE TABLE stock_alerts (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE, variant_id uuid NOT NULL REFERENCES product_variants(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (user_id, variant_id));
CREATE INDEX stock_alerts_variant_idx ON stock_alerts(variant_id);
ALTER TABLE stock_alerts ENABLE ROW LEVEL SECURITY;

ALTER TABLE reviews ADD COLUMN IF NOT EXISTS hidden_reason text;
ALTER TABLE review_reports ADD COLUMN IF NOT EXISTS resolved_by uuid REFERENCES users(id);
ALTER TABLE review_reports ADD COLUMN IF NOT EXISTS resolved_at timestamptz;
CREATE INDEX IF NOT EXISTS review_reports_open_idx ON review_reports(status, created_at);
