-- Universal dynamic Super Admin control: versioned configuration documents, settings registry with scoped
-- overrides and history, feature manager with dependencies and scoped overrides, soft delete / trash,
-- CMS pages, fee rules, custom roles and the platform-owned official store (permanent internal IDs).

-- ---------------------------------------------------------------- versioned configuration documents
-- One row per version of a document such as 'branding', 'website.header', 'homepage', 'store:<uuid>'.
CREATE TABLE config_versions (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  doc_key      text NOT NULL CHECK (doc_key ~ '^[a-z0-9_.:-]+$'),
  version_no   int NOT NULL,
  status       text NOT NULL CHECK (status IN ('default','draft','published','archived')),
  data         jsonb NOT NULL,
  note         text,
  created_by   uuid REFERENCES users(id),
  created_at   timestamptz NOT NULL DEFAULT now(),
  published_at timestamptz,
  published_by uuid REFERENCES users(id),
  UNIQUE (doc_key, version_no)
);
CREATE UNIQUE INDEX config_one_default   ON config_versions (doc_key) WHERE status = 'default';
CREATE UNIQUE INDEX config_one_draft     ON config_versions (doc_key) WHERE status = 'draft';
CREATE UNIQUE INDEX config_one_published ON config_versions (doc_key) WHERE status = 'published';
-- the protected factory default can never be edited or removed
CREATE OR REPLACE FUNCTION zb_protect_default_config() RETURNS trigger AS $$
BEGIN
  IF OLD.status = 'default' THEN RAISE EXCEPTION 'Protected default configuration cannot be changed or deleted'; END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER config_default_protected BEFORE UPDATE OR DELETE ON config_versions FOR EACH ROW EXECUTE FUNCTION zb_protect_default_config();
ALTER TABLE config_versions ENABLE ROW LEVEL SECURITY;

-- move site branding into the generic store (branding_versions is replaced)
INSERT INTO config_versions (doc_key, version_no, status, data, note, created_by, created_at, published_at, published_by)
SELECT 'branding', row_number() OVER (ORDER BY created_at, (status = 'default') DESC)::int, status, data, note, created_by, created_at, published_at, published_by
  FROM branding_versions;
DROP TABLE branding_versions;

-- ---------------------------------------------------------------- settings registry
CREATE TABLE setting_definitions (
  key            text PRIMARY KEY CHECK (key ~ '^[a-z0-9_.]+$'),
  section        text NOT NULL,
  label_en       text NOT NULL,
  label_ur       text,
  help_en        text NOT NULL,
  help_ur        text,
  value_type     text NOT NULL CHECK (value_type IN ('integer','money','percent_bps','boolean','text','url','phone','email','color','enum','json','duration_minutes','duration_hours','duration_days')),
  constraints    jsonb NOT NULL DEFAULT '{}'::jsonb,         -- {min,max,options,maxLength}
  default_value  jsonb NOT NULL,
  allowed_scopes text[] NOT NULL DEFAULT ARRAY[]::text[],   -- city, seller, category, product
  is_public      boolean NOT NULL DEFAULT false,            -- sent to website / app config endpoint
  requires_reauth boolean NOT NULL DEFAULT false,
  requires_app_build boolean NOT NULL DEFAULT false,         -- native Android change, needs a new build
  sort_order     int NOT NULL DEFAULT 100
);
ALTER TABLE setting_definitions ENABLE ROW LEVEL SECURITY;

CREATE TABLE setting_overrides (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  key        text NOT NULL REFERENCES setting_definitions(key) ON DELETE CASCADE,
  scope_type text NOT NULL CHECK (scope_type IN ('city','seller','category','product')),
  scope_id   uuid NOT NULL,
  value      jsonb NOT NULL,
  updated_by uuid REFERENCES users(id),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (key, scope_type, scope_id)
);
ALTER TABLE setting_overrides ENABLE ROW LEVEL SECURITY;

CREATE TABLE setting_history (
  id         bigserial PRIMARY KEY,
  key        text NOT NULL,
  scope_type text NOT NULL DEFAULT 'global',
  scope_id   uuid,
  old_value  jsonb,
  new_value  jsonb,
  reason     text,
  changed_by uuid REFERENCES users(id),
  changed_at timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER setting_history_append_only BEFORE UPDATE OR DELETE ON setting_history FOR EACH ROW EXECUTE FUNCTION zb_forbid_mutation();
ALTER TABLE setting_history ENABLE ROW LEVEL SECURITY;

-- ---------------------------------------------------------------- feature manager
ALTER TABLE feature_flags ADD COLUMN name_en text;
ALTER TABLE feature_flags ADD COLUMN name_ur text;
ALTER TABLE feature_flags ADD COLUMN category text NOT NULL DEFAULT 'marketplace';
ALTER TABLE feature_flags ADD COLUMN depends_on text[] NOT NULL DEFAULT ARRAY[]::text[];
ALTER TABLE feature_flags ADD COLUMN allowed_scopes text[] NOT NULL DEFAULT ARRAY['city']::text[];
ALTER TABLE feature_flags ADD COLUMN sort_order int NOT NULL DEFAULT 100;

-- generic overrides beyond city: seller, category, platform (web/android/admin) and role
CREATE TABLE feature_flag_overrides (
  flag_key   text NOT NULL REFERENCES feature_flags(key) ON DELETE CASCADE,
  scope_type text NOT NULL CHECK (scope_type IN ('seller','category','platform','role')),
  scope_value text NOT NULL,
  enabled    boolean NOT NULL,
  updated_by uuid REFERENCES users(id),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (flag_key, scope_type, scope_value)
);
ALTER TABLE feature_flag_overrides ENABLE ROW LEVEL SECURITY;

-- ---------------------------------------------------------------- soft delete / trash
ALTER TABLE audit_logs ADD COLUMN reason text;
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['categories','brands','products','banners','coupons','promotions','areas','delivery_zones',
                           'courier_providers','legal_pages','homepage_sections','media_assets'] LOOP
    EXECUTE format('ALTER TABLE %I ADD COLUMN deleted_at timestamptz, ADD COLUMN deleted_by uuid REFERENCES users(id), ADD COLUMN delete_reason text', t);
  END LOOP;
END $$;
ALTER TABLE banners ADD COLUMN archived_at timestamptz;
ALTER TABLE coupons ADD COLUMN archived_at timestamptz;

-- ---------------------------------------------------------------- CMS pages (custom informational pages)
CREATE TABLE cms_pages (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug        text NOT NULL CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  title_en    text NOT NULL,
  title_ur    text,
  blocks      jsonb NOT NULL DEFAULT '[]'::jsonb,   -- [{type:'text'|'image'|'button'|'faq', ...}]
  status      text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published','unpublished','archived')),
  seo_title   text,
  seo_description text,
  sort_order  int NOT NULL DEFAULT 100,
  published_at timestamptz,
  created_by  uuid REFERENCES users(id),
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  deleted_at  timestamptz,
  deleted_by  uuid REFERENCES users(id),
  delete_reason text
);
CREATE UNIQUE INDEX cms_pages_slug ON cms_pages (slug) WHERE deleted_at IS NULL;
CREATE TRIGGER cms_pages_touch BEFORE UPDATE ON cms_pages FOR EACH ROW EXECUTE FUNCTION zb_touch_updated_at();
ALTER TABLE cms_pages ENABLE ROW LEVEL SECURITY;

-- ---------------------------------------------------------------- configurable fees (subscription, registration, featured, advertising)
CREATE TABLE fee_rules (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  fee_type    text NOT NULL CHECK (fee_type IN ('seller_subscription','seller_registration','featured_product','featured_store','advertising','sponsored_click')),
  scope       text NOT NULL DEFAULT 'platform' CHECK (scope IN ('platform','city','category','seller')),
  city_id     uuid REFERENCES cities(id),
  category_id uuid REFERENCES categories(id),
  seller_id   uuid REFERENCES sellers(id),
  amount      bigint NOT NULL CHECK (amount >= 0),
  period      text NOT NULL DEFAULT 'one_time' CHECK (period IN ('one_time','daily','weekly','monthly','yearly','per_unit')),
  starts_at   timestamptz,
  ends_at     timestamptz,
  is_active   boolean NOT NULL DEFAULT true,
  note        text,
  created_by  uuid REFERENCES users(id),
  created_at  timestamptz NOT NULL DEFAULT now(),
  CHECK (scope <> 'city' OR city_id IS NOT NULL), CHECK (scope <> 'category' OR category_id IS NOT NULL),
  CHECK (scope <> 'seller' OR seller_id IS NOT NULL)
);
ALTER TABLE fee_rules ENABLE ROW LEVEL SECURITY;

-- ---------------------------------------------------------------- custom roles
ALTER TABLE roles ADD COLUMN description text;
ALTER TABLE roles ADD COLUMN created_by uuid REFERENCES users(id);
ALTER TABLE roles ADD COLUMN archived_at timestamptz;

-- ---------------------------------------------------------------- official store (platform-owned)
ALTER TABLE sellers ADD COLUMN is_platform_owned boolean NOT NULL DEFAULT false;
CREATE UNIQUE INDEX sellers_one_platform_owned ON sellers ((true)) WHERE is_platform_owned;
ALTER TABLE stores ADD COLUMN is_official boolean NOT NULL DEFAULT false;
ALTER TABLE stores ADD COLUMN is_active boolean NOT NULL DEFAULT true;     -- inactive = hidden from storefront, records kept
ALTER TABLE stores ADD COLUMN banner_key text;
ALTER TABLE stores ADD COLUMN show_badge boolean NOT NULL DEFAULT false;
ALTER TABLE stores ADD COLUMN theme jsonb NOT NULL DEFAULT '{}'::jsonb;
CREATE UNIQUE INDEX stores_one_official ON stores ((true)) WHERE is_official;

ALTER TABLE homepage_sections DROP CONSTRAINT IF EXISTS homepage_sections_kind_check;
