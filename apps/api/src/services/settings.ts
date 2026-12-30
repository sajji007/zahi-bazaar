// Settings Center: every configurable rule is described in setting_definitions (label, help, type, limits, scopes).
// Global values live in platform_settings; scoped overrides in setting_overrides. Resolution order:
// product > seller > category > city > global > definition default. Every change is validated, written to the
// append-only setting_history with old/new value and reason, audited, and bumps config_revision.
// Values already copied onto orders, settlements and ledger entries are never recalculated.
import { z } from 'zod';
import type { Db, Principal } from '../env';
import { AppError, fail } from '../lib/errors';
import { audit } from './core';
import { assertNoSecrets, bumpRevision } from './config';

export type ScopeType = 'city' | 'seller' | 'category' | 'product';
export interface SettingCtx { cityId?: string | null; sellerId?: string | null; categoryId?: string | null; productId?: string | null }

export interface SettingDef {
  key: string; section: string; label_en: string; label_ur: string | null; help_en: string; help_ur: string | null;
  value_type: string; constraints: { min?: number; max?: number; options?: string[]; maxLength?: number };
  default_value: unknown; allowed_scopes: string[]; is_public: boolean; requires_reauth: boolean; requires_app_build: boolean;
}

export const SECTIONS = ['general', 'branding', 'website', 'mobile_app', 'marketplace', 'official_store', 'seller', 'product',
  'category', 'city', 'delivery', 'courier', 'payment', 'commission', 'tax', 'financial', 'marketing', 'notification',
  'customer', 'security', 'backup', 'integration', 'features', 'seo'] as const;

export async function definition(db: Db, key: string): Promise<SettingDef> {
  const [d] = await db`SELECT * FROM setting_definitions WHERE key = ${key}`;
  if (!d) throw new AppError('not_found', 'Unknown setting');
  return d as unknown as SettingDef;
}

/** Validates a value against its definition. null is allowed only where the default is null ("not set"). */
export function validateValue(def: SettingDef, value: unknown): unknown {
  const c = def.constraints ?? {};
  if (value === null) {
    if (def.default_value === null) return null;
    fail('validation_failed', `${def.label_en} cannot be empty`);
  }
  const num = (int: boolean) => {
    let s = z.number(); if (int) s = s.int();
    if (c.min !== undefined) s = s.min(c.min, `${def.label_en} must be at least ${c.min}`);
    if (c.max !== undefined) s = s.max(c.max, `${def.label_en} must be at most ${c.max}`);
    return s;
  };
  const text = () => z.string().max(c.maxLength ?? 2000, `${def.label_en} is too long`);
  const schemas: Record<string, z.ZodTypeAny> = {
    integer: num(true), money: num(true).min(0), percent_bps: num(true).min(0).max(10_000),
    duration_minutes: num(true).min(0), duration_hours: num(true).min(0), duration_days: num(true).min(0),
    boolean: z.boolean(), text: text(), url: z.string().url().startsWith('https://', 'Use an https:// link'),
    phone: z.string().regex(/^\+?[0-9 -]{7,20}$/, 'Use a phone number like +92 300 1234567'),
    email: z.string().email(), color: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
    enum: z.enum((c.options?.length ? c.options : ['']) as [string, ...string[]]),
    json: z.record(z.string(), z.unknown()),
  };
  const r = schemas[def.value_type]?.safeParse(value);
  if (!r) fail('internal', 'Unknown setting type');
  if (!r!.success) throw new AppError('validation_failed', r!.error.issues[0]?.message ?? 'Invalid value', r!.error.flatten());
  if (def.value_type === 'json' || def.value_type === 'text') assertNoSecrets(value);
  if (def.value_type === 'text' && /-----BEGIN|sk_live_|AKIA[0-9A-Z]{16}/.test(String(value)))
    fail('validation_failed', 'This looks like a credential. Credentials are kept in server secrets, not in settings.');
  return r!.data;
}

async function globalValue(db: Db, def: SettingDef): Promise<unknown> {
  const [r] = await db`SELECT value FROM platform_settings WHERE key = ${def.key}`;
  return r ? r.value : def.default_value;
}

/** Resolve the effective value for a context. Returns the value and where it came from. */
export async function resolveSetting(db: Db, key: string, ctx: SettingCtx = {}): Promise<{ value: unknown; source: string }> {
  const def = await definition(db, key);
  const order: [ScopeType, string | null | undefined][] =
    [['product', ctx.productId], ['seller', ctx.sellerId], ['category', ctx.categoryId], ['city', ctx.cityId]];
  const wanted = order.filter(([t, id]) => id && def.allowed_scopes.includes(t));
  if (wanted.length) {
    const rows = await db`SELECT scope_type, scope_id, value FROM setting_overrides
      WHERE key = ${key} AND scope_id::text = ANY(${wanted.map(([, id]) => id as string)}::text[])
        AND scope_type = ANY(${wanted.map(([t]) => t)}::text[])`;
    for (const [t, id] of wanted) { const hit = rows.find((r) => r.scope_type === t && String(r.scope_id) === id); if (hit) return { value: hit.value, source: t }; }
  }
  return { value: await globalValue(db, def), source: 'global' };
}

export async function getSetting<T>(db: Db, key: string, ctx: SettingCtx = {}, fallback?: T): Promise<T> {
  try { return (await resolveSetting(db, key, ctx)).value as T; }
  catch (e) { if (fallback !== undefined && e instanceof AppError && e.code === 'not_found') return fallback; throw e; }
}

/** A JSON value for the database. "Empty" (null) is a real value here: without this, a limit could never be cleared again. */
const jb = (db: Db, v: unknown) => (v === null ? db`'null'::jsonb` : db.json(v as never));

/** Settings that need something the platform does not have yet. They stay at their safe value until it is connected. */
const NOT_CONNECTED: Record<string, { only: unknown; why: string }> = {
  'notification.order_sms': { only: false, why: 'SMS needs a paid SMS provider. None is connected, so this cannot be turned on yet.' },
  'integration.sms_provider': { only: 'none', why: 'No SMS provider is connected yet. Its keys must be added on the server first.' },
  'integration.courier_api_mode': { only: 'manual', why: 'No courier account is connected yet. Bookings are entered by hand for now.' },
};

export async function setGlobal(db: Db, p: Principal, key: string, value: unknown, reason?: string) {
  const def = await definition(db, key);
  const clean = validateValue(def, value);
  if (NOT_CONNECTED[key] && clean !== NOT_CONNECTED[key].only) fail('validation_failed', NOT_CONNECTED[key].why);
  const old = await globalValue(db, def);
  await db`INSERT INTO platform_settings (key, value, description, updated_by) VALUES (${key}, ${jb(db, clean)}, ${def.label_en}, ${p.userId})
           ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = now()`;
  await db`INSERT INTO setting_history (key, old_value, new_value, reason, changed_by)
           VALUES (${key}, ${jb(db, old)}, ${jb(db, clean)}, ${reason ?? null}, ${p.userId})`;
  await audit(db, p, 'setting.changed', 'setting', key, { before: old, after: clean, reason });
  await bumpRevision(db);
  return { key, value: clean, requiresAppBuild: def.requires_app_build };
}

export async function setOverride(db: Db, p: Principal, key: string, scopeType: ScopeType, scopeId: string, value: unknown | undefined, reason?: string) {
  const def = await definition(db, key);
  if (!def.allowed_scopes.includes(scopeType)) fail('validation_failed', `${def.label_en} cannot be set per ${scopeType}`);
  const [old] = await db`SELECT value FROM setting_overrides WHERE key = ${key} AND scope_type = ${scopeType} AND scope_id = ${scopeId}`;
  if (value === undefined) {
    await db`DELETE FROM setting_overrides WHERE key = ${key} AND scope_type = ${scopeType} AND scope_id = ${scopeId}`;
  } else {
    const clean = validateValue(def, value);
    await db`INSERT INTO setting_overrides (key, scope_type, scope_id, value, updated_by)
             VALUES (${key}, ${scopeType}, ${scopeId}, ${jb(db, clean)}, ${p.userId})
             ON CONFLICT (key, scope_type, scope_id) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = now()`;
    value = clean;
  }
  await db`INSERT INTO setting_history (key, scope_type, scope_id, old_value, new_value, reason, changed_by)
           VALUES (${key}, ${scopeType}, ${scopeId}, ${old ? db.json(old.value as never) : null},
                   ${value === undefined ? null : jb(db, value)}, ${reason ?? null}, ${p.userId})`;
  await audit(db, p, value === undefined ? 'setting.override_removed' : 'setting.override_set', 'setting', key,
    { before: old?.value ?? null, after: value ?? null, cityId: scopeType === 'city' ? scopeId : null, sellerId: scopeType === 'seller' ? scopeId : null, reason });
  await bumpRevision(db);
}

/** Settings Center listing with search (label, help, key, section) for one section or all. */
export async function listSettings(db: Db, opts: { section?: string; q?: string }) {
  const q = opts.q ? `%${opts.q.toLowerCase()}%` : null;
  return db`SELECT d.key, d.section, d.label_en, d.label_ur, d.help_en, d.help_ur, d.value_type, d.constraints, d.default_value,
                   d.allowed_scopes, d.is_public, d.requires_reauth, d.requires_app_build,
                   coalesce(ps.value, d.default_value) AS value, ps.updated_at, ps.updated_by,
                   (SELECT count(*) FROM setting_overrides o WHERE o.key = d.key)::int AS override_count
              FROM setting_definitions d LEFT JOIN platform_settings ps ON ps.key = d.key
             WHERE (${opts.section ?? null}::text IS NULL OR d.section = ${opts.section ?? null})
               AND (${q}::text IS NULL OR lower(d.key || ' ' || d.label_en || ' ' || d.help_en || ' ' || coalesce(d.label_ur,'') || ' ' || d.section) LIKE ${q})
             ORDER BY d.section, d.sort_order, d.key`;
}

/** Public, non-sensitive settings for website / app (only is_public=true; never secrets). */
export async function publicSettings(db: Db, cityId?: string | null): Promise<Record<string, unknown>> {
  const defs = await db`SELECT d.key, coalesce(ps.value, d.default_value) AS value,
                          (SELECT o.value FROM setting_overrides o WHERE o.key = d.key AND o.scope_type = 'city' AND o.scope_id = ${cityId ?? null}::uuid) AS city_value
                          FROM setting_definitions d LEFT JOIN platform_settings ps ON ps.key = d.key WHERE d.is_public`;
  return Object.fromEntries(defs.map((d) => [d.key as string, d.city_value ?? d.value]));
}

/** Restore one setting to its factory default (recorded in history like any change). */
export async function resetToDefault(db: Db, p: Principal, key: string, reason?: string) {
  const def = await definition(db, key);
  return setGlobal(db, p, key, def.default_value, reason ?? 'Reset to default');
}
