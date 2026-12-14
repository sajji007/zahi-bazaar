# Database Schema

PostgreSQL 16 (Supabase in production, reached from Workers through Hyperdrive). Source of truth: `db/migrations/*.sql`, applied
in order; seeds in `db/seed/`. 98 tables.

## Conventions
- UUID primary keys (`gen_random_uuid()`); permanent ids never change, so renaming a store, city or brand never breaks history.
- Money is `BIGINT` paisa (Rs 1 = 100). No floating point anywhere in money.
- Percentages are basis points (`rate_bps`, 100 = 1%).
- `created_at`/`updated_at` timestamps in UTC; reports use Asia/Karachi.
- Soft delete with `deleted_at` on deletable entities; financial and audit tables have no delete path (see DATA_DELETION_POLICY.md).
- Sensitive fields (settlement bank details, MFA secrets) are encrypted in the API with AES-GCM before storage.
- Row Level Security is enabled on every table and access is revoked from Supabase's `anon` and `authenticated` roles (migration 0005):
  only the API's server connection can read or write. The browser and app never talk to the database directly.

## Key relationships
- `orders` (one checkout) → `seller_orders` (one per seller and delivery method) → `order_items`; `order_events` keeps every status change.
- `inventory` + `inventory_reservations` + `inventory_movements` keep stock exact; reservations expire via the jobs table.
- `ledger_transactions` → `ledger_entries` (debits = credits, enforced) against `financial_accounts` (platform, per-seller, per-rider).
- `commission_rules` are never edited in place; a new rule ends the old one. Each seller order stores the rule and amount used.
- `config_versions` holds every version of each configuration document (`default`, `draft`, `published`, `archived`).
- `setting_definitions` / `setting_overrides` / `setting_history`; `feature_flags` / `feature_flag_city_overrides` / `feature_flag_overrides`.
- `audit_logs` stores actor, action, entity, old value, new value, reason and time.

## 0001_foundation.sql — Identity, roles, geography, flags, branding, audit, idempotency, jobs

`users`, `roles`, `permissions`, `role_permissions`, `countries`, `provinces`, `districts`, `cities`, `areas`, `delivery_zones`, `delivery_zone_areas`, `user_roles`, `sessions`, `otp_challenges`, `addresses`, `feature_flags`, `feature_flag_city_overrides`, `branding_versions`, `homepage_sections`, `banners`, `audit_logs`, `security_events`, `idempotency_keys`, `jobs`

## 0002_sellers_catalog.sql — Sellers, stores, staff, delivery settings, catalog, media, inventory, carts

`sellers`, `seller_documents`, `verification_requirements`, `seller_settlement_accounts`, `stores`, `seller_staff`, `seller_delivery_settings`, `seller_delivery_coverage`, `categories`, `brands`, `products`, `product_variants`, `media_assets`, `product_media`, `inventory`, `inventory_movements`, `inventory_reservations`

## 0003_orders_delivery.sql — Couriers, riders, orders, shipments, delivery confirmation, payments, returns, refunds

`carts`, `cart_items`, `wishlists`, `courier_providers`, `courier_rates`, `riders`, `orders`, `seller_orders`, `order_items`, `order_events`, `shipments`, `delivery_assignments`, `delivery_confirmations`, `courier_bookings`, `rider_cash_handovers`, `payments`, `payment_webhook_events`, `return_requests`, `return_items`, `refunds`

## 0004_finance_marketing_support.sql — Commission, ledger, settlements, coupons, promotions, reviews, support, notifications, fraud, backups, legal

`commission_rules`, `financial_accounts`, `ledger_transactions`, `ledger_entries`, `settlements`, `commission_payments`, `seller_appeals`, `financial_adjustments`, `coupons`, `coupon_redemptions`, `promotions`, `referrals`, `loyalty_points`, `reviews`, `review_reports`, `support_tickets`, `ticket_messages`, `notifications`, `notification_preferences`, `device_tokens`, `notification_deliveries`, `fraud_flags`, `backup_records`, `legal_pages`, `account_deletion_requests`, `integration_links`, `franchise_territories`

## 0005_rls_lockdown.sql — RLS on all tables, revoke anon/authenticated access


## 0006_platform_settings.sql — Platform settings key/value

`platform_settings`

## 0007_seller_order_tax.sql — Tax column on seller orders


## 0008_dynamic_control.sql — Config versions, settings registry, feature overrides, CMS pages, fee rules, trash columns

`config_versions`, `setting_definitions`, `setting_overrides`, `setting_history`, `feature_flag_overrides`, `cms_pages`, `fee_rules`
