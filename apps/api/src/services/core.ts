// Cross-cutting services: audit log, security events, feature flags, RBAC, jobs, notifications.
import type { Db, Principal, RoleGrant } from '../env';
import { AppError, fail } from '../lib/errors';

// ---------------------------------------------------------------- audit + security
export async function audit(db: Db, p: Principal | null, action: string, entityType: string, entityId: string | null,
  extra: { cityId?: string | null; sellerId?: string | null; before?: unknown; after?: unknown; requestId?: string; reason?: string | null } = {}) {
  await db`INSERT INTO audit_logs (actor_id, actor_role, action, entity_type, entity_id, city_id, seller_id, before, after, request_id, reason)
    VALUES (${p?.userId ?? null}, ${p?.grants.map((g) => g.role).join(',') ?? null}, ${action}, ${entityType}, ${entityId},
            ${extra.cityId ?? null}, ${extra.sellerId ?? null}, ${extra.before === undefined ? null : db.json(extra.before as never)},
            ${extra.after === undefined ? null : db.json(extra.after as never)}, ${extra.requestId ?? null}, ${extra.reason ?? null})`;
}

export async function securityEvent(db: Db, userId: string | null, kind: string, detail: Record<string, unknown> = {}) {
  await db`INSERT INTO security_events (user_id, kind, detail) VALUES (${userId}, ${kind}, ${db.json(detail as never)})`;
}

// ---------------------------------------------------------------- feature flags (backend enforced)
// A feature can be switched globally and per city, seller, category, platform (web/android/seller_portal/admin) or role.
// Rule: any matching "off" wins; otherwise any matching "on" can enable a globally-off feature for that scope; otherwise
// the global value. A feature is also off while any feature it depends on is off. Flags only gate NEW actions — orders,
// payments and ledger entries already created are never changed when a feature is switched off.
export interface FlagCtx { cityId?: string | null; sellerId?: string | null; categoryId?: string | null; platform?: string | null; role?: string | null }

export async function flagStates(db: Db, ctx: FlagCtx = {}): Promise<Record<string, boolean>> {
  const pairs: [string, string][] = [];
  if (ctx.sellerId) pairs.push(['seller', ctx.sellerId]);
  if (ctx.categoryId) pairs.push(['category', ctx.categoryId]);
  if (ctx.platform) pairs.push(['platform', ctx.platform]);
  if (ctx.role) pairs.push(['role', ctx.role]);
  // the three lookups are independent, so they are asked at the same time
  const [flags, cityRows, scoped] = await Promise.all([
    db`SELECT key, enabled, depends_on FROM feature_flags`,
    ctx.cityId ? db`SELECT flag_key, enabled FROM feature_flag_city_overrides WHERE city_id = ${ctx.cityId}` : Promise.resolve([]),
    pairs.length ? db`SELECT o.flag_key, o.enabled FROM feature_flag_overrides o
      JOIN unnest(${pairs.map((x) => x[0])}::text[], ${pairs.map((x) => x[1])}::text[]) AS m(t, v) ON o.scope_type = m.t AND o.scope_value = m.v` : Promise.resolve([]),
  ]);
  const overrides = new Map<string, boolean[]>();
  for (const r of [...cityRows, ...scoped]) {
    const k = r.flag_key as string; overrides.set(k, [...(overrides.get(k) ?? []), r.enabled as boolean]);
  }
  const base = new Map<string, { on: boolean; deps: string[] }>();
  for (const f of flags) {
    const o = overrides.get(f.key as string) ?? [];
    const on = o.includes(false) ? false : o.includes(true) ? true : (f.enabled as boolean);
    base.set(f.key as string, { on, deps: (f.depends_on as string[]) ?? [] });
  }
  const out: Record<string, boolean> = {};
  const visit = (k: string, stack: string[] = []): boolean => {
    if (k in out) return out[k];
    const f = base.get(k);
    if (!f || stack.includes(k)) return false;
    out[k] = f.on && f.deps.every((d) => visit(d, [...stack, k]));
    return out[k];
  };
  for (const k of base.keys()) visit(k);
  return out;
}

export async function flagEnabled(db: Db, key: string, cityId?: string | null, ctx: Omit<FlagCtx, 'cityId'> = {}): Promise<boolean> {
  return (await flagStates(db, { ...ctx, cityId }))[key] ?? false;
}

export async function requireFlag(db: Db, key: string, cityId?: string | null, ctx: Omit<FlagCtx, 'cityId'> = {}) {
  if (!(await flagEnabled(db, key, cityId, ctx))) fail('feature_disabled', `The "${key}" feature is currently disabled`);
}

export async function allFlags(db: Db, cityId?: string | null, ctx: Omit<FlagCtx, 'cityId'> = {}): Promise<Record<string, boolean>> {
  return flagStates(db, { ...ctx, cityId });
}

// ---------------------------------------------------------------- RBAC
export async function loadGrants(db: Db, userId: string): Promise<RoleGrant[]> {
  const rows = await db`
    SELECT ur.role_code, ur.city_id, ur.seller_id, r.requires_mfa,
           coalesce(array_agg(rp.permission_code) FILTER (WHERE rp.permission_code IS NOT NULL), '{}') AS perms
      FROM user_roles ur JOIN roles r ON r.code = ur.role_code
      LEFT JOIN role_permissions rp ON rp.role_code = ur.role_code
     WHERE ur.user_id = ${userId}
     GROUP BY ur.id, r.requires_mfa`;
  return rows.map((r) => ({
    role: r.role_code as string, cityId: (r.city_id as string) ?? null, sellerId: (r.seller_id as string) ?? null,
    requiresMfa: r.requires_mfa as boolean, permissions: r.perms as string[],
  }));
}

export function requireUser(p: Principal | null): Principal {
  if (!p) throw new AppError('unauthenticated', 'Please log in');
  return p;
}

const CITY_SCOPED_ROLES = new Set(['city_manager']);

function grantCovers(g: RoleGrant, perm: string, cityId: string | null | undefined): boolean {
  if (!g.permissions.includes(perm)) return false;
  if (g.cityId) return cityId != null && g.cityId === cityId;      // scoped assignment
  if (CITY_SCOPED_ROLES.has(g.role)) return false;                 // city role without city = nothing
  return true;                                                      // global staff role
}

/** Staff permission check. cityId = the city the target record belongs to (or null for global records). */
export function can(p: Principal | null, perm: string, cityId?: string | null): boolean {
  if (!p) return false;
  return p.grants.some((g) => grantCovers(g, perm, cityId) && (!g.requiresMfa || p.mfaVerified));
}

export function requirePerm(p: Principal | null, perm: string, cityId?: string | null): Principal {
  const u = requireUser(p);
  const covering = u.grants.filter((g) => grantCovers(g, perm, cityId));
  if (covering.length === 0) throw new AppError('forbidden', 'You do not have permission for this action');
  if (covering.every((g) => g.requiresMfa) && !u.mfaVerified)
    throw new AppError('mfa_required', 'Two-factor verification is required for this action');
  return u;
}

/** For list endpoints: 'all' or the list of cities this principal may see for `perm`. */
export function citiesFor(p: Principal | null, perm: string): 'all' | string[] {
  if (!p) return [];
  const gs = p.grants.filter((g) => g.permissions.includes(perm) && (!g.requiresMfa || p.mfaVerified));
  if (gs.some((g) => !g.cityId && !CITY_SCOPED_ROLES.has(g.role))) return 'all';
  return [...new Set(gs.filter((g) => g.cityId).map((g) => g.cityId as string))];
}

export function requireReauth(p: Principal, withinMinutes = p.reauthMinutes ?? 10) {
  if (!p.reauthAt || Date.now() - p.reauthAt.getTime() > withinMinutes * 60_000)
    throw new AppError('reauth_required', 'Please confirm your password again for this sensitive action');
}

// seller access: owner/manager/catalog/delivery staff of that seller
export type SellerRole = 'seller_owner' | 'seller_manager' | 'seller_catalog' | 'seller_delivery';
export function sellerAccess(p: Principal | null, sellerId: string, allowed: SellerRole[]): boolean {
  if (!p) return false;
  return p.grants.some((g) => g.sellerId === sellerId && (allowed as string[]).includes(g.role));
}
export function requireSeller(p: Principal | null, sellerId: string, allowed: SellerRole[], staffPerm?: string, cityId?: string | null): Principal {
  const u = requireUser(p);
  if (sellerAccess(u, sellerId, allowed)) return u;
  if (staffPerm && can(u, staffPerm, cityId)) return u;   // authorized Zahi staff (audited by caller)
  throw new AppError('forbidden', 'You do not have access to this store');
}
export function sellerIdsOf(p: Principal | null): string[] {
  return [...new Set((p?.grants ?? []).filter((g) => g.sellerId).map((g) => g.sellerId as string))];
}

// ---------------------------------------------------------------- jobs + notifications
export async function enqueueJob(db: Db, kind: string, payload: Record<string, unknown>, dedupeKey?: string, runAfter?: Date) {
  await db`INSERT INTO jobs (kind, payload, dedupe_key, run_after)
           VALUES (${kind}, ${db.json(payload as never)}, ${dedupeKey ?? null}, ${runAfter ?? new Date()})
           ON CONFLICT (dedupe_key) DO NOTHING`;
}

/** Who answers for a shop: its owner and managers; for the Official Store (its owner is a system account) the staff who run it. */
export async function shopPeople(db: Db, sellerId: string): Promise<string[]> {
  const rows = await db`SELECT ur.user_id FROM user_roles ur WHERE ur.seller_id = ${sellerId} AND ur.role_code IN ('seller_owner','seller_manager')
    UNION SELECT ur.user_id FROM user_roles ur JOIN stores st ON st.seller_id = ${sellerId} AND st.is_official JOIN users u ON u.id = ur.user_id AND u.status = 'active'
       WHERE ur.role_code = 'super_admin' OR ur.role_code IN (SELECT role_code FROM role_permissions WHERE permission_code = 'official_store.manage')`;
  return rows.map((r) => r.user_id as string);
}

const REFUSED = ['customer_refused', 'customer_unreachable', 'customer_not_home'];
/** How a customer's other orders ended, on all of Zahi Bazaar: two numbers, never where or what. For a query over seller_orders so, orders o. */
export const customerRecordSql = (db: Db) => db`(SELECT count(*)::int FROM seller_orders x JOIN orders ox ON ox.id = x.order_id WHERE ox.customer_id = o.customer_id AND x.id <> so.id AND x.status IN ('delivered','completed')) AS took,
      (SELECT count(*)::int FROM seller_orders x JOIN orders ox ON ox.id = x.order_id WHERE ox.customer_id = o.customer_id AND x.id <> so.id AND x.status NOT IN ('delivered','completed')
          AND EXISTS (SELECT 1 FROM shipments sh WHERE sh.seller_order_id = x.id AND sh.failed_reason = ANY(${REFUSED}))) AS refused`;
export async function customerRecord(db: Db, userId: string): Promise<{ refused: number; tookSince: boolean }> {
  const rows = await db`SELECT so.status IN ('delivered','completed') AS took, EXISTS (SELECT 1 FROM shipments sh WHERE sh.seller_order_id = so.id AND sh.failed_reason = ANY(${REFUSED})) AS refused
      FROM seller_orders so JOIN orders o ON o.id = so.order_id WHERE o.customer_id = ${userId} ORDER BY o.placed_at DESC LIMIT 50`;
  const last = rows.findIndex((r) => r.refused && !r.took);
  return { refused: rows.filter((r) => r.refused && !r.took).length, tookSince: last > 0 && rows.slice(0, last).some((r) => r.took) };
}

/** News for the people who run Zahi Bazaar: the Super Admin and staff with that permission. Each kind has its own switch (alert_…).
 *  The one who did it is told too: the owner asked for that. `link` is a page of the admin side. */
export async function notifyStaff(db: Db, flag: string, perm: string, title: string, body: string, link: string) {
  if (!(await db`SELECT 1 FROM feature_flags WHERE key = ${flag} AND enabled`).length) return;
  const to = await db`SELECT DISTINCT ur.user_id FROM user_roles ur JOIN users u ON u.id = ur.user_id AND u.status = 'active'
       WHERE ur.seller_id IS NULL AND ur.city_id IS NULL AND (ur.role_code = 'super_admin' OR ur.role_code IN (SELECT role_code FROM role_permissions WHERE permission_code = ${perm}))`;
  for (const r of to) await notify(db, r.user_id as string, `staff.${flag.slice(6)}`, title, body.slice(0, 200), { link });
}

export async function notify(db: Db, userId: string, event: string, title: string, body: string, data: Record<string, unknown> = {}) {
  const [n] = await db`INSERT INTO notifications (user_id, event, title, body, data)
                        VALUES (${userId}, ${event}, ${title}, ${body}, ${db.json(data as never)}) RETURNING id`;
  await enqueueJob(db, 'notification.deliver', { notificationId: n.id }, `notif:${n.id}`);
  return n.id as string;
}
