-- Per-city category switches: Super Admin chooses which categories a city offers.
-- No row = the category is on in that city (so existing cities keep working). enabled = false hides it there:
-- its products are not listed or sold to customers in that city, and sellers there cannot add products to it.
CREATE TABLE IF NOT EXISTS city_categories (
  city_id     uuid NOT NULL REFERENCES cities(id),
  category_id uuid NOT NULL REFERENCES categories(id),
  enabled     boolean NOT NULL DEFAULT true,
  updated_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (city_id, category_id)
);
ALTER TABLE city_categories ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS cities_district_idx ON cities(district_id);
