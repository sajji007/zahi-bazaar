-- Migration 0002: sellers, stores, delivery settings, catalog, media, inventory

CREATE TABLE sellers (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id     uuid NOT NULL REFERENCES users(id),
  business_name     text NOT NULL,
  owner_name        text NOT NULL,
  contact_phone     text NOT NULL,
  contact_email     citext,
  business_category text,
  city_id           uuid NOT NULL REFERENCES cities(id),
  area_id           uuid REFERENCES areas(id),
  shop_address      text NOT NULL,
  status            text NOT NULL DEFAULT 'draft'
                    CHECK (status IN ('draft','pending_verification','approved','rejected','suspended','temporarily_closed')),
  management_model  text NOT NULL DEFAULT 'self_managed'
                    CHECK (management_model IN ('self_managed','zahi_managed','hybrid')),
  rejection_reason  text,
  commission_free_until timestamptz,          -- commission-free trial
  commission_credit_limit bigint NOT NULL DEFAULT 2000000, -- paisa (PKR 20,000)
  commission_due_days int NOT NULL DEFAULT 7,
  new_orders_restricted boolean NOT NULL DEFAULT false,      -- recovery restriction (existing orders unaffected)
  restriction_reason text,
  preferred_delivery_methods text[] NOT NULL DEFAULT ARRAY['seller_delivery']::text[],
  approved_at       timestamptz,
  approved_by       uuid REFERENCES users(id),
  created_by        uuid REFERENCES users(id),
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX sellers_city_status_idx ON sellers(city_id, status);
CREATE TRIGGER sellers_touch BEFORE UPDATE ON sellers FOR EACH ROW EXECUTE FUNCTION zb_touch_updated_at();

ALTER TABLE user_roles ADD CONSTRAINT user_roles_seller_fk FOREIGN KEY (seller_id) REFERENCES sellers(id) ON DELETE CASCADE;

-- Private verification documents (object keys in the PRIVATE bucket only)
CREATE TABLE seller_documents (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_id   uuid NOT NULL REFERENCES sellers(id) ON DELETE CASCADE,
  doc_type    text NOT NULL,                 -- cnic_front, cnic_back, shop_photo, ntn, ...
  storage_key text NOT NULL,
  status      text NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted','accepted','rejected')),
  reviewed_by uuid REFERENCES users(id),
  reviewed_at timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE verification_requirements (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  doc_type    text NOT NULL UNIQUE,
  label_en    text NOT NULL,
  label_ur    text,
  is_required boolean NOT NULL DEFAULT true
);

-- Settlement account details are stored encrypted (AES-GCM, key outside DB)
CREATE TABLE seller_settlement_accounts (
  seller_id     uuid PRIMARY KEY REFERENCES sellers(id) ON DELETE CASCADE,
  method        text NOT NULL CHECK (method IN ('bank','jazzcash','easypaisa','cash')),
  details_enc   text NOT NULL,
  display_hint  text,                        -- e.g. "HBL ****1234"
  updated_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE stores (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_id    uuid NOT NULL UNIQUE REFERENCES sellers(id) ON DELETE CASCADE,
  slug         text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name         text NOT NULL,
  name_ur      text,
  description  text,
  description_ur text,
  logo_key     text,
  is_verified  boolean NOT NULL DEFAULT false,
  pickup_enabled boolean NOT NULL DEFAULT false,
  pickup_address text,
  pickup_hours jsonb NOT NULL DEFAULT '{}'::jsonb,
  rating_avg   numeric(3,2) NOT NULL DEFAULT 0,
  rating_count int NOT NULL DEFAULT 0,
  created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE seller_staff (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_id  uuid NOT NULL REFERENCES sellers(id) ON DELETE CASCADE,
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  staff_role text NOT NULL CHECK (staff_role IN ('manager','catalog','delivery')),
  is_active  boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (seller_id, user_id)
);

CREATE TABLE seller_delivery_settings (
  seller_id            uuid PRIMARY KEY REFERENCES sellers(id) ON DELETE CASCADE,
  self_delivery_enabled boolean NOT NULL DEFAULT true,
  default_charge       bigint NOT NULL DEFAULT 10000 CHECK (default_charge >= 0),   -- PKR 100
  free_delivery_above  bigint CHECK (free_delivery_above IS NULL OR free_delivery_above >= 0),
  minimum_order        bigint NOT NULL DEFAULT 0 CHECK (minimum_order >= 0),
  estimated_minutes    int NOT NULL DEFAULT 120,
  working_hours        jsonb NOT NULL DEFAULT '{"start":"09:00","end":"21:00"}'::jsonb,
  weekly_holidays      int[] NOT NULL DEFAULT ARRAY[]::int[],   -- 0 = Sunday ... 6 = Saturday
  paused               boolean NOT NULL DEFAULT false,
  daily_capacity       int CHECK (daily_capacity IS NULL OR daily_capacity > 0),
  updated_at           timestamptz NOT NULL DEFAULT now()
);

-- Area/zone specific charges; a zone row covers every area in that zone
CREATE TABLE seller_delivery_coverage (
  id        uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_id uuid NOT NULL REFERENCES sellers(id) ON DELETE CASCADE,
  zone_id   uuid REFERENCES delivery_zones(id) ON DELETE CASCADE,
  area_id   uuid REFERENCES areas(id) ON DELETE CASCADE,
  charge    bigint CHECK (charge IS NULL OR charge >= 0),   -- NULL = use default_charge
  CHECK ((zone_id IS NULL) <> (area_id IS NULL))
);
CREATE INDEX seller_cov_seller_idx ON seller_delivery_coverage(seller_id);

-- ---------------------------------------------------------------------------
-- Catalog
-- ---------------------------------------------------------------------------
CREATE TABLE categories (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  parent_id  uuid REFERENCES categories(id),
  slug       text NOT NULL UNIQUE,
  name_en    text NOT NULL,
  name_ur    text,
  icon_key   text,
  attribute_schema jsonb NOT NULL DEFAULT '[]'::jsonb,   -- configurable category attributes
  returns_allowed  boolean NOT NULL DEFAULT true,
  return_window_days int NOT NULL DEFAULT 7,
  is_restricted    boolean NOT NULL DEFAULT false,         -- needs extra moderation
  is_prohibited    boolean NOT NULL DEFAULT false,         -- listing blocked
  is_active  boolean NOT NULL DEFAULT true,
  sort_order int NOT NULL DEFAULT 100
);

CREATE TABLE brands (
  id      uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug    text NOT NULL UNIQUE,
  name    text NOT NULL,
  is_active boolean NOT NULL DEFAULT true
);

CREATE TABLE products (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_id     uuid NOT NULL REFERENCES sellers(id),
  store_id      uuid NOT NULL REFERENCES stores(id),
  category_id   uuid NOT NULL REFERENCES categories(id),
  brand_id      uuid REFERENCES brands(id),
  slug          text NOT NULL UNIQUE,
  title_en      text NOT NULL,
  title_ur      text,
  description_en text,
  description_ur text,
  search_aliases text,                           -- Roman Urdu aliases, e.g. "chawal rice"
  condition     text NOT NULL DEFAULT 'new' CHECK (condition IN ('new','used','refurbished')),
  warranty      text,
  returnable    boolean NOT NULL DEFAULT true,
  attributes    jsonb NOT NULL DEFAULT '{}'::jsonb,
  status        text NOT NULL DEFAULT 'draft'
                CHECK (status IN ('draft','pending_review','published','rejected','archived')),
  moderation_note text,
  -- delivery eligibility at product level (cannot override platform/city restrictions)
  allow_seller_delivery boolean NOT NULL DEFAULT true,
  allow_courier   boolean NOT NULL DEFAULT false,
  allow_pickup    boolean NOT NULL DEFAULT true,
  allow_rider     boolean NOT NULL DEFAULT true,
  cod_allowed     boolean NOT NULL DEFAULT true,
  weight_grams  int NOT NULL DEFAULT 500 CHECK (weight_grams > 0),
  length_cm     numeric(6,1),
  width_cm      numeric(6,1),
  height_cm     numeric(6,1),
  seo_title     text,
  seo_description text,
  video_key     text,
  sold_count    int NOT NULL DEFAULT 0,
  rating_avg    numeric(3,2) NOT NULL DEFAULT 0,
  rating_count  int NOT NULL DEFAULT 0,
  published_at  timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  search_vector tsvector GENERATED ALWAYS AS (
    setweight(to_tsvector('simple', coalesce(title_en,'')), 'A') ||
    setweight(to_tsvector('simple', coalesce(title_ur,'')), 'A') ||
    setweight(to_tsvector('simple', coalesce(search_aliases,'')), 'B') ||
    setweight(to_tsvector('simple', coalesce(description_en,'')), 'C')
  ) STORED
);
CREATE INDEX products_search_idx ON products USING gin(search_vector);
CREATE INDEX products_listing_idx ON products(status, category_id, published_at DESC);
CREATE INDEX products_seller_idx ON products(seller_id, status);
CREATE TRIGGER products_touch BEFORE UPDATE ON products FOR EACH ROW EXECUTE FUNCTION zb_touch_updated_at();

CREATE TABLE product_variants (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id  uuid NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  sku         text NOT NULL,
  barcode     text,
  options     jsonb NOT NULL DEFAULT '{}'::jsonb,       -- {"color":"Red","size":"M"}
  color_hex   text,
  price       bigint NOT NULL CHECK (price > 0),
  sale_price  bigint CHECK (sale_price IS NULL OR (sale_price > 0)),
  image_key   text,
  is_active   boolean NOT NULL DEFAULT true,
  created_at  timestamptz NOT NULL DEFAULT now(),
  CHECK (sale_price IS NULL OR sale_price <= price)
);
CREATE UNIQUE INDEX variants_sku_per_product ON product_variants(product_id, sku);
CREATE INDEX variants_product_idx ON product_variants(product_id);

CREATE TABLE media_assets (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_seller_id uuid REFERENCES sellers(id) ON DELETE SET NULL,
  bucket       text NOT NULL CHECK (bucket IN ('public','private')),
  storage_key  text NOT NULL UNIQUE,
  mime_type    text NOT NULL,
  byte_size    int NOT NULL CHECK (byte_size > 0),
  sha256       text NOT NULL,
  width        int,
  height       int,
  status       text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','ready','orphaned','deleted')),
  orphaned_at  timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX media_sha_idx ON media_assets(owner_seller_id, sha256);

CREATE TABLE product_media (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  variant_id uuid REFERENCES product_variants(id) ON DELETE CASCADE,
  media_id   uuid NOT NULL REFERENCES media_assets(id),
  kind       text NOT NULL DEFAULT 'image' CHECK (kind IN ('image','video')),
  sort_order int NOT NULL DEFAULT 0
);

-- ---------------------------------------------------------------------------
-- Inventory: stock never goes negative, reserved never exceeds on_hand
-- ---------------------------------------------------------------------------
CREATE TABLE inventory (
  variant_id   uuid PRIMARY KEY REFERENCES product_variants(id) ON DELETE CASCADE,
  on_hand      int NOT NULL DEFAULT 0 CHECK (on_hand >= 0),
  reserved     int NOT NULL DEFAULT 0 CHECK (reserved >= 0),
  sold         int NOT NULL DEFAULT 0 CHECK (sold >= 0),
  returned     int NOT NULL DEFAULT 0 CHECK (returned >= 0),
  damaged      int NOT NULL DEFAULT 0 CHECK (damaged >= 0),
  low_stock_threshold int NOT NULL DEFAULT 5,
  updated_at   timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT inventory_reserved_le_on_hand CHECK (reserved <= on_hand)
);

CREATE TABLE inventory_movements (
  id         bigserial PRIMARY KEY,
  variant_id uuid NOT NULL REFERENCES product_variants(id),
  kind       text NOT NULL CHECK (kind IN ('stock_in','adjustment','reserve','release','sale','return','damage','import')),
  qty_delta  int NOT NULL,         -- change to on_hand (or reserved for reserve/release)
  reason     text,
  ref_type   text,
  ref_id     text,
  actor_id   uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX inv_mov_variant_idx ON inventory_movements(variant_id, created_at DESC);
CREATE TRIGGER inventory_movements_append_only BEFORE UPDATE OR DELETE ON inventory_movements
  FOR EACH ROW EXECUTE FUNCTION zb_forbid_mutation();

CREATE TABLE inventory_reservations (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  variant_id uuid NOT NULL REFERENCES product_variants(id),
  order_item_id uuid,                -- set when the order is created
  qty        int NOT NULL CHECK (qty > 0),
  status     text NOT NULL DEFAULT 'active' CHECK (status IN ('active','committed','released','expired')),
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX inv_res_active_idx ON inventory_reservations(expires_at) WHERE status = 'active';
