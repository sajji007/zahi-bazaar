-- The shop's own look (banner and colour columns exist since 0008), pictures of the shop, a one-line notice,
-- items the shop puts first, and customers a shop no longer takes orders from.
ALTER TABLE stores ADD COLUMN photo_keys text[] NOT NULL DEFAULT '{}';
ALTER TABLE stores ADD COLUMN notice text CHECK (char_length(notice) <= 160);
ALTER TABLE products ADD COLUMN pinned_at timestamptz;

CREATE TABLE seller_blocks (
  seller_id   uuid NOT NULL REFERENCES sellers(id) ON DELETE CASCADE,
  customer_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (seller_id, customer_id)
);
CREATE INDEX seller_blocks_customer_idx ON seller_blocks(customer_id);
ALTER TABLE seller_blocks ENABLE ROW LEVEL SECURITY;

-- A shop the owner has taken off the marketplace. Its past orders and money records stay.
ALTER TABLE sellers DROP CONSTRAINT sellers_status_check;
ALTER TABLE sellers ADD CONSTRAINT sellers_status_check CHECK (status IN ('draft','pending_verification','approved','rejected','suspended','temporarily_closed','removed'));
