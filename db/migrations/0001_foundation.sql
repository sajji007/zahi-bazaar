-- Zahi Bazaar — A Product of Zahi Tech
-- Migration 0001: foundation (identity, RBAC, geography, feature flags, branding, audit)
-- Money is always stored as BIGINT paisa (1 PKR = 100 paisa). Timestamps are UTC (timestamptz).

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS citext;

-- ---------------------------------------------------------------------------
-- Generic helpers
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION zb_touch_updated_at() RETURNS trigger AS $$
BEGIN NEW.updated_at := now(); RETURN NEW; END; $$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION zb_forbid_mutation() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'table % is append-only (% not allowed)', TG_TABLE_NAME, TG_OP
    USING ERRCODE = 'insufficient_privilege';
END; $$ LANGUAGE plpgsql;

-- ---------------------------------------------------------------------------
-- Users, roles, permissions
-- ---------------------------------------------------------------------------
CREATE TABLE users (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  phone           text UNIQUE,
  email           citext UNIQUE,
  full_name       text NOT NULL,
  password_hash   text,
  status          text NOT NULL DEFAULT 'active'
                  CHECK (status IN ('active','suspended','pending_verification','deletion_requested','deleted')),
  phone_verified_at timestamptz,
  email_verified_at timestamptz,
  mfa_enabled     boolean NOT NULL DEFAULT false,
  mfa_secret_enc  text,                  -- AES-GCM encrypted TOTP secret
  preferred_locale text NOT NULL DEFAULT 'ur' CHECK (preferred_locale IN ('ur','en')),
  failed_login_count int NOT NULL DEFAULT 0,
  locked_until    timestamptz,
  last_login_at   timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  CHECK (phone IS NOT NULL OR email IS NOT NULL)
);
CREATE TRIGGER users_touch BEFORE UPDATE ON users FOR EACH ROW EXECUTE FUNCTION zb_touch_updated_at();

CREATE TABLE roles (
  code        text PRIMARY KEY,
  name_en     text NOT NULL,
  name_ur     text,
  requires_mfa boolean NOT NULL DEFAULT false,
  is_system   boolean NOT NULL DEFAULT true
);

CREATE TABLE permissions (
  code        text PRIMARY KEY,
  description text NOT NULL
);

CREATE TABLE role_permissions (
  role_code       text NOT NULL REFERENCES roles(code) ON DELETE CASCADE,
  permission_code text NOT NULL REFERENCES permissions(code) ON DELETE CASCADE,
  PRIMARY KEY (role_code, permission_code)
);

-- ---------------------------------------------------------------------------
-- Geography: Country -> Province -> District -> City -> Area -> Delivery Zone
-- ---------------------------------------------------------------------------
CREATE TABLE countries (
  id       uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code     text NOT NULL UNIQUE,          -- ISO 3166-1 alpha-2
  name_en  text NOT NULL,
  name_ur  text
);

CREATE TABLE provinces (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  country_id uuid NOT NULL REFERENCES countries(id),
  name_en    text NOT NULL,
  name_ur    text,
  UNIQUE (country_id, name_en)
);

CREATE TABLE districts (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  province_id uuid NOT NULL REFERENCES provinces(id),
  name_en     text NOT NULL,
  name_ur     text,
  UNIQUE (province_id, name_en)
);

CREATE TABLE cities (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  district_id  uuid NOT NULL REFERENCES districts(id),
  slug         text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name_en      text NOT NULL,
  name_ur      text,
  launch_state text NOT NULL DEFAULT 'coming_soon'
               CHECK (launch_state IN ('coming_soon','pilot_preparation','soft_launch','active','paused')),
  is_visible                 boolean NOT NULL DEFAULT true,
  seller_registration        boolean NOT NULL DEFAULT false,
  customer_registration      boolean NOT NULL DEFAULT true,
  local_shopping             boolean NOT NULL DEFAULT false,
  seller_self_delivery       boolean NOT NULL DEFAULT false,
  zahi_rider_service         boolean NOT NULL DEFAULT false,
  nationwide_outbound        boolean NOT NULL DEFAULT false,
  nationwide_inbound         boolean NOT NULL DEFAULT false,
  store_pickup               boolean NOT NULL DEFAULT false,
  checkout_enabled           boolean NOT NULL DEFAULT false,  -- live checkout only when ops ready
  latitude     numeric(9,6),
  longitude    numeric(9,6),
  sort_order   int NOT NULL DEFAULT 100,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER cities_touch BEFORE UPDATE ON cities FOR EACH ROW EXECUTE FUNCTION zb_touch_updated_at();

CREATE TABLE areas (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  city_id     uuid NOT NULL REFERENCES cities(id),
  kind        text NOT NULL DEFAULT 'area' CHECK (kind IN ('area','mohalla','village','market','other')),
  name_en     text NOT NULL,
  name_ur     text,
  postal_code text,
  latitude    numeric(9,6),
  longitude   numeric(9,6),
  is_serviceable boolean NOT NULL DEFAULT true,
  created_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (city_id, name_en)
);
CREATE INDEX areas_city_idx ON areas(city_id);

CREATE TABLE delivery_zones (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  city_id    uuid NOT NULL REFERENCES cities(id),
  name_en    text NOT NULL,
  name_ur    text,
  is_active  boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (city_id, name_en)
);

CREATE TABLE delivery_zone_areas (
  zone_id uuid NOT NULL REFERENCES delivery_zones(id) ON DELETE CASCADE,
  area_id uuid NOT NULL REFERENCES areas(id) ON DELETE CASCADE,
  PRIMARY KEY (zone_id, area_id)
);

-- User role assignments, optionally scoped to a city or a seller
CREATE TABLE user_roles (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role_code  text NOT NULL REFERENCES roles(code),
  city_id    uuid REFERENCES cities(id),
  seller_id  uuid,                       -- FK added in 0002 (sellers)
  granted_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX user_roles_unique ON user_roles(user_id, role_code,
  coalesce(city_id,'00000000-0000-0000-0000-000000000000'::uuid),
  coalesce(seller_id,'00000000-0000-0000-0000-000000000000'::uuid));

CREATE TABLE sessions (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  refresh_hash  text NOT NULL UNIQUE,
  mfa_verified  boolean NOT NULL DEFAULT false,
  reauth_at     timestamptz,            -- last strong re-authentication
  user_agent    text,
  ip_hash       text,
  created_at    timestamptz NOT NULL DEFAULT now(),
  expires_at    timestamptz NOT NULL,
  revoked_at    timestamptz
);
CREATE INDEX sessions_user_idx ON sessions(user_id) WHERE revoked_at IS NULL;

CREATE TABLE otp_challenges (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  destination text NOT NULL,            -- phone or email
  purpose     text NOT NULL CHECK (purpose IN ('register','login','password_reset','delivery','pickup')),
  code_hash   text NOT NULL,
  attempts    int NOT NULL DEFAULT 0,
  expires_at  timestamptz NOT NULL,
  consumed_at timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX otp_dest_idx ON otp_challenges(destination, purpose, created_at DESC);

CREATE TABLE addresses (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  label       text NOT NULL DEFAULT 'home' CHECK (label IN ('home','office','other')),
  recipient_name text NOT NULL,
  phone       text NOT NULL,
  city_id     uuid NOT NULL REFERENCES cities(id),
  area_id     uuid REFERENCES areas(id),
  line1       text NOT NULL,
  landmark    text,
  postal_code text,
  latitude    numeric(9,6),             -- optional, GPS never required
  longitude   numeric(9,6),
  is_default  boolean NOT NULL DEFAULT false,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX addresses_user_idx ON addresses(user_id);

-- ---------------------------------------------------------------------------
-- Feature flags (global with optional per-city override), enforced in backend
-- ---------------------------------------------------------------------------
CREATE TABLE feature_flags (
  key         text PRIMARY KEY,
  enabled     boolean NOT NULL,
  description text NOT NULL,
  updated_by  uuid REFERENCES users(id),
  updated_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE feature_flag_city_overrides (
  flag_key text NOT NULL REFERENCES feature_flags(key) ON DELETE CASCADE,
  city_id  uuid NOT NULL REFERENCES cities(id) ON DELETE CASCADE,
  enabled  boolean NOT NULL,
  PRIMARY KEY (flag_key, city_id)
);

-- ---------------------------------------------------------------------------
-- Dynamic branding (Save Draft / Preview / Publish / Restore Default)
-- ---------------------------------------------------------------------------
CREATE TABLE branding_versions (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  status       text NOT NULL CHECK (status IN ('default','draft','published','archived')),
  data         jsonb NOT NULL,
  note         text,
  created_by   uuid REFERENCES users(id),
  created_at   timestamptz NOT NULL DEFAULT now(),
  published_at timestamptz,
  published_by uuid REFERENCES users(id)
);
CREATE UNIQUE INDEX branding_one_published ON branding_versions((status)) WHERE status = 'published';
CREATE UNIQUE INDEX branding_one_default   ON branding_versions((status)) WHERE status = 'default';
CREATE UNIQUE INDEX branding_one_draft     ON branding_versions((status)) WHERE status = 'draft';

CREATE TABLE homepage_sections (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  city_id    uuid REFERENCES cities(id) ON DELETE CASCADE,  -- NULL = all cities
  kind       text NOT NULL CHECK (kind IN ('banners','categories','flash_sale','local_stores','popular',
                 'recommended','new_arrivals','nationwide','free_delivery','recently_viewed','featured_sellers',
                 'city_promotions')),
  title_en   text,
  title_ur   text,
  is_visible boolean NOT NULL DEFAULT true,
  sort_order int NOT NULL DEFAULT 100,
  config     jsonb NOT NULL DEFAULT '{}'::jsonb
);

CREATE TABLE banners (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  city_id    uuid REFERENCES cities(id) ON DELETE CASCADE,  -- NULL = global
  placement  text NOT NULL DEFAULT 'home_hero',
  image_key  text NOT NULL,
  link_url   text,
  alt_en     text,
  alt_ur     text,
  starts_at  timestamptz,
  ends_at    timestamptz,
  is_active  boolean NOT NULL DEFAULT true,
  sort_order int NOT NULL DEFAULT 100,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------------
-- Audit and security logs (append-only)
-- ---------------------------------------------------------------------------
CREATE TABLE audit_logs (
  id          bigserial PRIMARY KEY,
  actor_id    uuid,
  actor_role  text,
  action      text NOT NULL,
  entity_type text NOT NULL,
  entity_id   text,
  city_id     uuid,
  seller_id   uuid,
  before      jsonb,
  after       jsonb,
  request_id  text,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_entity_idx ON audit_logs(entity_type, entity_id);
CREATE INDEX audit_created_idx ON audit_logs(created_at DESC);
CREATE TRIGGER audit_logs_append_only BEFORE UPDATE OR DELETE ON audit_logs
  FOR EACH ROW EXECUTE FUNCTION zb_forbid_mutation();

CREATE TABLE security_events (
  id         bigserial PRIMARY KEY,
  user_id    uuid,
  kind       text NOT NULL,       -- login_failed, login_locked, mfa_failed, permission_denied, ...
  detail     jsonb NOT NULL DEFAULT '{}'::jsonb,
  ip_hash    text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX security_events_created_idx ON security_events(created_at DESC);
CREATE TRIGGER security_events_append_only BEFORE UPDATE OR DELETE ON security_events
  FOR EACH ROW EXECUTE FUNCTION zb_forbid_mutation();

-- Generic idempotency store for POST endpoints
CREATE TABLE idempotency_keys (
  key          text NOT NULL,
  user_id      uuid NOT NULL,
  scope        text NOT NULL,
  request_hash text NOT NULL,
  response     jsonb,
  status_code  int,
  created_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, scope, key)
);

-- Database-backed background jobs (reliable, retried, idempotent workers)
CREATE TABLE jobs (
  id           bigserial PRIMARY KEY,
  kind         text NOT NULL,
  payload      jsonb NOT NULL DEFAULT '{}'::jsonb,
  dedupe_key   text UNIQUE,
  status       text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','running','done','failed','dead')),
  attempts     int NOT NULL DEFAULT 0,
  max_attempts int NOT NULL DEFAULT 5,
  run_after    timestamptz NOT NULL DEFAULT now(),
  locked_at    timestamptz,
  last_error   text,
  created_at   timestamptz NOT NULL DEFAULT now(),
  finished_at  timestamptz
);
CREATE INDEX jobs_ready_idx ON jobs(run_after) WHERE status = 'queued';
