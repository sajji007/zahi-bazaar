// Safe deletion: soft delete -> Trash Bin -> restore, with dependency checks. Permanent purge only for eligible
// items that are past the retention period and no longer referenced anywhere. Financial records, orders,
// settlements, audit logs and legal records are never deleted (use reversals, archival or anonymisation instead).
import type { Db, Principal } from '../env';
import { AppError, fail } from '../lib/errors';
import { audit, notifyStaff } from './core';
import { getSetting } from './settings';

interface Check { sql: (db: Db, id: string) => Promise<number>; message: string }
interface Entity {
  table: string; idCol: string; label: string; perm: string; purgeable: boolean;
  blockDelete: Check[];          // active references that must be moved/removed first
  blockPurge: Check[];           // any reference at all (history included)
  onDelete?: (db: Db, id: string) => Promise<void>;
}

const n = async (rows: Promise<readonly Record<string, unknown>[]>) => Number((await rows)[0]?.n ?? 0);

export const ENTITIES: Record<string, Entity> = {
  category: { table: 'categories', idCol: 'id', label: 'name_en', perm: 'categories.manage', purgeable: true,
    blockDelete: [
      { sql: (db, id) => n(db`SELECT count(*) n FROM categories WHERE parent_id = ${id} AND deleted_at IS NULL`), message: 'It still has sub-categories' },
      { sql: (db, id) => n(db`SELECT count(*) n FROM products WHERE category_id = ${id} AND deleted_at IS NULL`), message: 'Products are still listed in it; move them first' }],
    blockPurge: [{ sql: (db, id) => n(db`SELECT count(*) n FROM products WHERE category_id = ${id}`), message: 'Products (including old ones) still refer to it' },
      { sql: (db, id) => n(db`SELECT count(*) n FROM categories WHERE parent_id = ${id}`), message: 'Sub-categories still refer to it' }] },
  brand: { table: 'brands', idCol: 'id', label: 'name', perm: 'categories.manage', purgeable: true,
    blockDelete: [{ sql: (db, id) => n(db`SELECT count(*) n FROM products WHERE brand_id = ${id} AND deleted_at IS NULL`), message: 'Products still use this brand' }],
    blockPurge: [{ sql: (db, id) => n(db`SELECT count(*) n FROM products WHERE brand_id = ${id}`), message: 'Products still refer to it' }] },
  product: { table: 'products', idCol: 'id', label: 'title_en', perm: 'products.moderate', purgeable: true,
    blockDelete: [],
    blockPurge: [{ sql: (db, id) => n(db`SELECT count(*) n FROM order_items WHERE product_id = ${id}`), message: 'It appears on customer orders, so it is kept for order history' },
      { sql: (db, id) => n(db`SELECT count(*) n FROM reviews WHERE product_id = ${id}`), message: 'It has customer reviews' },
      { sql: (db, id) => n(db`SELECT (SELECT count(*) FROM purchase_order_items i JOIN product_variants v ON v.id = i.variant_id WHERE v.product_id = ${id}) + (SELECT count(*) FROM official_stock_events e JOIN product_variants v ON v.id = e.variant_id WHERE v.product_id = ${id}) n`), message: 'It is part of the Official Store purchase or stock history' }],
    onDelete: async (db, id) => { await db`UPDATE products SET status = 'archived' WHERE id = ${id}`; } },
  banner: { table: 'banners', idCol: 'id', label: 'alt_en', perm: 'banners.manage', purgeable: true, blockDelete: [], blockPurge: [] },
  coupon: { table: 'coupons', idCol: 'id', label: 'code', perm: 'coupons.manage', purgeable: true,
    blockDelete: [],
    blockPurge: [{ sql: (db, id) => n(db`SELECT count(*) n FROM coupon_redemptions WHERE coupon_id = ${id}`), message: 'It was used on orders, so it is kept for the financial record' }],
    onDelete: async (db, id) => { await db`UPDATE coupons SET is_active = false WHERE id = ${id}`; } },
  promotion: { table: 'promotions', idCol: 'id', label: 'title_en', perm: 'coupons.manage', purgeable: true, blockDelete: [], blockPurge: [],
    onDelete: async (db, id) => { await db`UPDATE promotions SET is_active = false WHERE id = ${id}`; } },
  area: { table: 'areas', idCol: 'id', label: 'name_en', perm: 'geo.manage', purgeable: true,
    blockDelete: [{ sql: (db, id) => n(db`SELECT count(*) n FROM seller_delivery_coverage WHERE area_id = ${id}`), message: 'Sellers still deliver to this area' }],
    blockPurge: [{ sql: (db, id) => n(db`SELECT (SELECT count(*) FROM addresses WHERE area_id = ${id}) + (SELECT count(*) FROM orders WHERE dest_area_id = ${id}) + (SELECT count(*) FROM delivery_zone_areas WHERE area_id = ${id}) n`), message: 'Addresses, orders or zones still refer to it' }] },
  delivery_zone: { table: 'delivery_zones', idCol: 'id', label: 'name_en', perm: 'geo.manage', purgeable: true,
    blockDelete: [{ sql: (db, id) => n(db`SELECT count(*) n FROM seller_delivery_coverage WHERE zone_id = ${id}`), message: 'Sellers still deliver to this zone' }],
    blockPurge: [{ sql: (db, id) => n(db`SELECT count(*) n FROM seller_delivery_coverage WHERE zone_id = ${id}`), message: 'Sellers still refer to it' }],
    onDelete: async (db, id) => { await db`UPDATE delivery_zones SET is_active = false WHERE id = ${id}`; } },
  courier_provider: { table: 'courier_providers', idCol: 'id', label: 'name', perm: 'couriers.manage', purgeable: true,
    blockDelete: [{ sql: (db, id) => n(db`SELECT count(*) n FROM courier_bookings WHERE provider_id = ${id} AND reconciled_at IS NULL`), message: 'It has parcels that are not reconciled yet' }],
    blockPurge: [{ sql: (db, id) => n(db`SELECT (SELECT count(*) FROM courier_bookings WHERE provider_id = ${id}) + (SELECT count(*) FROM courier_rates WHERE provider_id = ${id}) n`), message: 'Bookings or rates still refer to it' }],
    onDelete: async (db, id) => { await db`UPDATE courier_providers SET is_active = false WHERE id = ${id}`; } },
  legal_page: { table: 'legal_pages', idCol: 'slug', label: 'title_en', perm: 'legal.manage', purgeable: false, blockDelete: [], blockPurge: [] },
  homepage_section: { table: 'homepage_sections', idCol: 'id', label: 'kind', perm: 'website.manage', purgeable: true, blockDelete: [], blockPurge: [] },
  cms_page: { table: 'cms_pages', idCol: 'id', label: 'title_en', perm: 'pages.manage', purgeable: true, blockDelete: [], blockPurge: [] },
  media_asset: { table: 'media_assets', idCol: 'id', label: 'storage_key', perm: 'products.moderate', purgeable: true,
    blockDelete: [{ sql: (db, id) => mediaRefs(db, id), message: 'This image is still used by a product, store, banner or published page' }],
    blockPurge: [{ sql: (db, id) => mediaRefs(db, id), message: 'This image is still used somewhere' }] },
};

/** Never deletable through any interface. */
export const PROTECTED = new Set(['order', 'seller_order', 'order_item', 'payment', 'refund', 'settlement', 'ledger_transaction',
  'ledger_entry', 'commission_payment', 'financial_adjustment', 'audit_log', 'security_event', 'setting_history', 'legal_page_version',
  'rider_cash_handover', 'courier_remittance', 'backup_record']);

async function mediaRefs(db: Db, id: string): Promise<number> {
  const [m] = await db`SELECT storage_key FROM media_assets WHERE id = ${id}`;
  if (!m) return 0;
  const key = m.storage_key as string;
  return n(db`SELECT (SELECT count(*) FROM product_media WHERE media_id = ${id})
                   + (SELECT count(*) FROM stores WHERE logo_key = ${key} OR banner_key = ${key})
                   + (SELECT count(*) FROM banners WHERE image_key = ${key} AND deleted_at IS NULL)
                   + (SELECT count(*) FROM config_versions WHERE status IN ('published','draft','default') AND data::text LIKE ${'%' + key + '%'}) n`);
}

export function entity(type: string): Entity {
  if (PROTECTED.has(type)) throw new AppError('forbidden', 'This record is part of the permanent financial or legal history and cannot be deleted. Use a reversal or archive instead.');
  const e = ENTITIES[type];
  if (!e) throw new AppError('not_found', 'Unknown item type');
  return e;
}

async function load(db: Db, e: Entity, id: string) {
  const [row] = await db`SELECT * FROM ${db(e.table)} WHERE ${db(e.idCol)} = ${id}`;
  if (!row) fail('not_found', 'Item not found');
  return row!;
}

export async function dependencyReport(db: Db, type: string, id: string, purge = false) {
  const e = entity(type);
  const problems: { message: string; count: number }[] = [];
  for (const ch of purge ? e.blockPurge : e.blockDelete) { const c = await ch.sql(db, id); if (c > 0) problems.push({ message: ch.message, count: c }); }
  return problems;
}

export async function softDelete(db: Db, p: Principal, type: string, id: string, reason: string) {
  const e = entity(type);
  const row = await load(db, e, id);
  if (row.deleted_at) fail('conflict', 'Already in the Trash Bin');
  const problems = await dependencyReport(db, type, id);
  if (problems.length) throw new AppError('conflict', problems.map((x) => `${x.message} (${x.count})`).join('; '), { blockedBy: problems });
  await db`UPDATE ${db(e.table)} SET deleted_at = now(), deleted_by = ${p.userId}, delete_reason = ${reason} WHERE ${db(e.idCol)} = ${id}`;
  if (e.onDelete) await e.onDelete(db, id);
  await notifyStaff(db, 'alert_deletes', 'trash.view', 'Kuch hataya gaya', `${type.replace(/_/g, ' ')}: ${row[e.label] ?? id}. Trash se wapas aa sakta hai.`, '/admin/trash');
  await audit(db, p, 'trash.deleted', type, id, { before: row, reason });
  return { type, id, label: row[e.label] ?? id };
}

export async function restore(db: Db, p: Principal, type: string, id: string, reason?: string) {
  const e = entity(type);
  const row = await load(db, e, id);
  if (!row.deleted_at) fail('conflict', 'This item is not in the Trash Bin');
  if (type === 'category' && row.parent_id) {
    const [parent] = await db`SELECT deleted_at FROM categories WHERE id = ${row.parent_id as string}`;
    if (parent?.deleted_at) fail('conflict', 'Restore the parent category first');
  }
  await db`UPDATE ${db(e.table)} SET deleted_at = NULL, deleted_by = NULL, delete_reason = NULL WHERE ${db(e.idCol)} = ${id}`;
  // restored items come back switched off / as draft so nothing reappears on the storefront without review
  if (type === 'product') await db`UPDATE products SET status = 'draft' WHERE id = ${id}`;
  await audit(db, p, 'trash.restored', type, id, { after: { restored: true }, reason });
  return { type, id, label: row[e.label] ?? id };
}

export async function purge(db: Db, p: Principal, type: string, id: string, reason: string) {
  const e = entity(type);
  if (!e.purgeable) fail('forbidden', 'This kind of record is kept permanently and can only be archived');
  const row = await load(db, e, id);
  if (!row.deleted_at) fail('conflict', 'Move the item to the Trash Bin first');
  const days = Number(await getSetting(db, 'backup.trash_retention_days', {}, 30));
  const ageDays = (Date.now() - new Date(row.deleted_at as string).getTime()) / 86_400_000;
  if (ageDays < days) fail('conflict', `Items stay in the Trash Bin for ${days} days before permanent deletion (${Math.ceil(days - ageDays)} days left)`);
  const problems = await dependencyReport(db, type, id, true);
  if (problems.length) throw new AppError('conflict', problems.map((x) => `${x.message} (${x.count})`).join('; '), { blockedBy: problems });
  await db`DELETE FROM ${db(e.table)} WHERE ${db(e.idCol)} = ${id}`;
  await audit(db, p, 'trash.purged', type, id, { before: row, reason });
  return { type, id };
}

export async function listTrash(db: Db, type?: string) {
  const types = type ? [type] : Object.keys(ENTITIES);
  const out: unknown[] = [];
  for (const t of types) {
    const e = entity(t);
    const rows = await db`SELECT ${db(e.idCol)}::text AS id, ${db(e.label)}::text AS label, deleted_at, deleted_by, delete_reason
                            FROM ${db(e.table)} WHERE deleted_at IS NOT NULL ORDER BY deleted_at DESC LIMIT 200`;
    out.push(...rows.map((r) => ({ type: t, ...r, purgeable: e.purgeable })));
  }
  return out;
}
