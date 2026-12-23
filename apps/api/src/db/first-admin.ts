// Creates the first Super Admin of a new installation (owner's own name, mobile or email, and password).
// Used by the command line (create-super-admin.ts) and by the Windows app's "Shop server" first-run screen.
// Refuses if a Super Admin already exists: further admins are added in Admin → Roles. MFA is set up at first sign-in.
import type { Db, Sql } from '../env';
import { hashPassword } from '../lib/crypto';
import { checkPasswordStrength, normalizePhone } from '../services/auth';

export interface FirstAdminInput { name: string; phone?: string; email?: string; password: string; reason: string }

export async function hasSuperAdmin(sql: Sql | Db): Promise<boolean> {
  const [r] = await sql`SELECT 1 FROM user_roles WHERE role_code = 'super_admin' LIMIT 1`;
  return !!r;
}

export const createFirstSuperAdmin = (sql: Sql, inp: FirstAdminInput) => sql.begin((tx) => createSuperAdmin(tx as unknown as Db, inp)) as Promise<{ userId: string }>;

/** The same inside a transaction that is already open. */
export async function createSuperAdmin(tx: Db, inp: FirstAdminInput): Promise<{ userId: string }> {
  const name = inp.name.trim();
  if (name.length < 2 || name.length > 80) throw new Error('Please enter your name (2 to 80 letters).');
  const phone = inp.phone?.trim() ? normalizePhone(inp.phone) : null;
  const email = inp.email?.trim() ? inp.email.trim().toLowerCase() : null;
  if (!phone && !email) throw new Error('Please enter a mobile number or an email address.');
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error('Please enter a valid email address.');
  checkPasswordStrength(inp.password);
  if (inp.password.length < 10) throw new Error('For the Super Admin, use a password of at least 10 characters.');
  if (await hasSuperAdmin(tx)) throw new Error('A Super Admin already exists. Add more admins from Admin → Roles.');
  const [taken] = await tx`SELECT 1 FROM users WHERE (${phone}::text IS NOT NULL AND phone = ${phone}) OR (${email}::text IS NOT NULL AND email = ${email})`;
  if (taken) throw new Error('This mobile number or email is already used by another account.');
  const [u] = await tx`INSERT INTO users (phone, email, full_name, password_hash, preferred_locale)
    VALUES (${phone}, ${email}, ${name}, ${await hashPassword(inp.password)}, 'en') RETURNING id`;
  await tx`INSERT INTO user_roles (user_id, role_code) VALUES (${u.id as string}, 'super_admin')`;
  await tx`INSERT INTO audit_logs (actor_id, action, entity_type, entity_id, reason) VALUES (${u.id as string}, 'super_admin.bootstrap', 'user', ${u.id as string}, ${inp.reason})`;
  return { userId: u.id as string };
}

/** Opens a city for orders (soft launch: checkout, seller sign-up, self delivery, pickup) and adds the given areas. */
export async function openCityForOrders(sql: Sql, slug: string, areas: { en: string; ur?: string }[]) {
  const [city] = await sql`UPDATE cities SET launch_state = 'soft_launch', checkout_enabled = true, seller_registration = true, local_shopping = true,
      seller_self_delivery = true, store_pickup = true WHERE slug = ${slug} RETURNING id`;
  if (!city) throw new Error(`City ${slug} not found`);
  for (const a of areas) {
    const en = a.en.trim();
    if (!en) continue;
    await sql`INSERT INTO areas (city_id, kind, name_en, name_ur) SELECT ${city.id as string}, 'area', ${en.slice(0, 80)}, ${a.ur?.trim() || null}
      WHERE NOT EXISTS (SELECT 1 FROM areas WHERE city_id = ${city.id as string} AND lower(name_en) = lower(${en.slice(0, 80)}))`;
  }
  return { cityId: city.id as string };
}
