// "Start from zero": empties everything people made (accounts, shops, items, orders, money, chats, pictures) and keeps what the
// owner set up (settings, commission, cities, areas, categories, courier rates, pages, banners, look, switches).
// It is one transaction: either all of it happens or nothing. There is no way back except the encrypted backup taken before.
import type { Db, Sql } from '../env';

const SYSTEM = 'a0000000-0000-4000-8000-000000000000', OFFICIAL = 'a0000000-0000-4000-8000-000000000001';

/** Emptied completely. TRUNCATE without CASCADE: if a table outside this list still points here, the database refuses and nothing happens. */
export const WIPE = ['outside_usage', 'login_handoffs', 'account_deletion_requests', 'addresses', 'audit_logs', 'backup_records', 'cart_items', 'carts', 'chat_messages', 'chats', 'commission_payments', 'coupon_redemptions', 'coupons',
  'courier_bookings', 'delivery_assignments', 'delivery_confirmations', 'device_tokens', 'device_watch', 'financial_adjustments', 'fraud_flags', 'idempotency_keys', 'inventory', 'inventory_movements', 'inventory_reservations',
  'jobs', 'ledger_entries', 'ledger_transactions', 'loyalty_points', 'notification_deliveries', 'notification_preferences', 'notifications', 'official_expenses', 'official_stock_events', 'order_events',
  'order_items', 'orders', 'otp_challenges', 'payment_webhook_events', 'payments', 'product_media', 'product_variants', 'products', 'promotions', 'purchase_order_items', 'purchase_orders', 'push_subscriptions',
  'order_waits', 'rate_limits', 'referrals', 'refunds', 'return_items', 'return_requests', 'review_reports', 'reviews', 'rider_applications', 'rider_cash_handovers', 'riders', 'security_events', 'seller_appeals', 'seller_blocks', 'seller_documents',
  'seller_orders', 'seller_staff', 'sessions', 'setting_history', 'settlements', 'shipments', 'supplier_payments', 'suppliers', 'support_tickets', 'ticket_messages', 'variant_costs', 'warehouse_stock', 'wishlists',
  'seller_agreement_signatures', 'collected_coupons', 'bundle_deals', 'bundle_deal_items', 'store_follows', 'sale_reminders', 'bulk_requests', 'rider_payouts', 'product_edits', 'platform_expenses', 'delivery_code_tries', 'stock_alerts'];
/** Only the rows that belong to people or shops go; the Official Store and the system account stay. */
export const PARTLY = ['users', 'user_roles', 'sellers', 'stores', 'seller_delivery_settings', 'seller_delivery_coverage', 'seller_settlement_accounts', 'commission_rules', 'fee_rules',
  'financial_accounts', 'setting_overrides', 'feature_flag_overrides', 'media_assets', 'media_blobs', 'app_keys', 'integration_links', 'roles', 'role_permissions'];
/** The owner's set-up: untouched. */
export const KEEP = ['outside_services', 'payment_accounts', 'areas', 'banners', 'brands', 'categories', 'cities', 'city_categories', 'cms_pages', 'config_versions', 'countries', 'courier_providers', 'courier_rates', 'delivery_zone_areas',
  'delivery_zones', 'districts', 'feature_flag_city_overrides', 'feature_flags', 'franchise_territories', 'homepage_sections', 'legal_pages', 'permissions', 'platform_settings', 'provinces',
  'setting_definitions', 'verification_requirements', 'warehouses', 'zb_schema_migrations', 'zb_seed_runs'];

const COUNTED = ['users', 'sellers', 'products', 'orders', 'ledger_entries', 'chats', 'media_assets', 'notifications', 'categories', 'areas', 'platform_settings', 'banners', 'config_versions'];
export async function counts(db: Db) {
  const out: Record<string, number> = {};
  for (const t of COUNTED) out[t] = Number((await db`SELECT count(*)::int AS n FROM ${db(t)}`)[0].n);
  out.users_who_can_log_in = Number((await db`SELECT count(*)::int AS n FROM users WHERE id <> ${SYSTEM}`)[0].n);
  out.staff = Number((await db`SELECT count(DISTINCT user_id)::int AS n FROM user_roles WHERE role_code NOT IN ('customer','rider') AND seller_id IS NULL AND user_id <> ${SYSTEM}`)[0].n);
  out.shops_besides_official = Number((await db`SELECT count(*)::int AS n FROM sellers WHERE id <> ${OFFICIAL}`)[0].n);
  return out;
}

/** `setupHash`: SHA-256 of the one-time code with which the owner makes his new admin account (/admin/setup). */
export async function freshStart(sql: Sql, setupHash: string, hours = 72) {
  if (!/^[0-9a-f]{64}$/.test(setupHash)) throw new Error('A SHA-256 hash of the one-time setup code is needed; without it nobody could open the admin side again.');
  return sql.begin(async (tx) => {
    const before = await counts(tx as unknown as Db);
    await tx.unsafe(`TRUNCATE ${WIPE.map((t) => `"${t}"`).join(', ')} RESTART IDENTITY`);
    for (const t of ['seller_delivery_settings', 'seller_delivery_coverage', 'seller_settlement_accounts', 'commission_rules', 'fee_rules']) await tx`DELETE FROM ${tx(t)} WHERE seller_id IS NOT NULL AND seller_id <> ${OFFICIAL}`;
    const shops = (await tx`SELECT id::text FROM sellers WHERE id <> ${OFFICIAL}`).map((r) => r.id as string);
    await tx`DELETE FROM setting_overrides WHERE scope_type IN ('seller', 'product')`;
    await tx`DELETE FROM feature_flag_overrides WHERE scope_type = 'seller'`;
    await tx`DELETE FROM user_roles WHERE user_id <> ${SYSTEM}`;
    // whatever the owner set up keeps standing, now in the name of the system account
    const refs = await tx`SELECT c.conrelid::regclass::text AS t, a.attname AS col FROM pg_constraint c JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
        WHERE c.contype = 'f' AND c.confrelid = 'users'::regclass AND c.confdeltype IN ('a', 'r') ORDER BY 1, 2`;
    for (const r of refs) if (!WIPE.includes(r.t as string)) await tx`UPDATE ${tx(r.t as string)} SET ${tx(r.col as string)} = ${SYSTEM} WHERE ${tx(r.col as string)} IS NOT NULL AND ${tx(r.col as string)} <> ${SYSTEM}`;
    if (shops.length) {
      await tx`DELETE FROM financial_accounts WHERE owner_id = ANY(${shops}::uuid[])`;
      await tx`DELETE FROM stores WHERE seller_id = ANY(${shops}::uuid[])`;
      await tx`DELETE FROM sellers WHERE id = ANY(${shops}::uuid[])`;
    }
    await tx`UPDATE stores SET rating_avg = 0, rating_count = 0 WHERE is_official`;
    // pictures: only those used by the look, the banners, the pages or the Official Store stay
    const [{ used }] = await tx`SELECT concat_ws(' ', (SELECT string_agg(value::text, ' ') FROM platform_settings), (SELECT string_agg(data::text, ' ') FROM config_versions), (SELECT string_agg(b::text, ' ') FROM banners b),
        (SELECT string_agg(p::text, ' ') FROM cms_pages p), (SELECT string_agg(h::text, ' ') FROM homepage_sections h), (SELECT string_agg(k::text, ' ') FROM categories k), (SELECT string_agg(s::text, ' ') FROM stores s)) AS used`;
    const gone = (await tx`SELECT storage_key FROM media_assets UNION SELECT storage_key FROM media_blobs`).map((r) => r.storage_key as string).filter((k) => !String(used).includes(k));
    if (gone.length) { await tx`DELETE FROM media_assets WHERE storage_key = ANY(${gone})`; await tx`DELETE FROM media_blobs WHERE storage_key = ANY(${gone})`; }
    await tx`DELETE FROM users WHERE id <> ${SYSTEM}`;
    await tx`INSERT INTO app_keys (name, value_enc) VALUES ('admin_setup', ${JSON.stringify({ hash: setupHash, until: Date.now() + hours * 3600_000 })})
        ON CONFLICT (name) DO UPDATE SET value_enc = EXCLUDED.value_enc, created_at = now()`;
    const after = await counts(tx as unknown as Db);
    for (const k of ['products', 'orders', 'ledger_entries', 'chats', 'users_who_can_log_in', 'shops_besides_official', 'staff']) if (after[k] !== 0) throw new Error(`Stopped and undone: ${k} is still ${after[k]}`);
    for (const k of ['categories', 'areas', 'platform_settings', 'banners', 'config_versions']) if (after[k] !== before[k]) throw new Error(`Stopped and undone: ${k} changed from ${before[k]} to ${after[k]}`);
    return { before, after };
  });
}
