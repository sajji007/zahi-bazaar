// Owner's account tool for the test site, run only from the "Accounts (test site)" GitHub workflow.
//   ACTION=list          read-only: every account with its role, a masked number/email, and its shop (if any)
//   ACTION=reset-admin   sets the Super Admin's password to the STAGING_ADMIN_PASSWORD secret, clears the failed-login lock
//                        and logs out its sessions. RESET_MFA=true also removes its authenticator link (set up again at next login).
//   ACTION=refresh       removes every NON-staff account (customers, sellers, riders) with its shop, items and photos.
//                        Staff accounts (Super Admin etc.) and the system account of the Official Store stay. Stops without removing anything
//                        if any order exists, because orders are kept as records.
// Passwords are read from the environment only and never printed.
import { createSql } from './client';
import { configurePasswordHashing, hashPassword } from '../lib/crypto';
import { checkPasswordStrength } from '../services/auth';

const NON_STAFF = ['customer', 'rider', 'seller_owner', 'seller_manager', 'seller_catalog', 'seller_delivery'];
const { DATABASE_URL: url, ACTION: action = 'list' } = process.env;
if (!url) { console.error('DATABASE_URL is required'); process.exit(1); }
const sql = createSql(url, { max: 1 });
configurePasswordHashing(process.env.APP_ENV ?? 'production', process.env.PASSWORD_HASH_ITERATIONS);

const maskPhone = (p?: string | null) => (p ? `${p.slice(0, 3)}*******${p.slice(-3)}` : '');
const maskEmail = (e?: string | null) => { if (!e) return ''; const [a, d] = e.split('@'); return `${a.slice(0, 2)}***@${d}`; };

// Staff accounts, plus the platform's own system account that owns the Official Store: these always stay.
async function staffIds(): Promise<Set<string>> {
  const rows = await sql`SELECT DISTINCT user_id FROM user_roles WHERE role_code <> ALL(${NON_STAFF})
    UNION SELECT s.owner_user_id FROM sellers s JOIN stores st ON st.seller_id = s.id WHERE st.is_official`;
  return new Set(rows.map((r) => r.user_id as string));
}

async function list() {
  const users = await sql`SELECT u.id, u.full_name, u.phone, u.email, u.mfa_enabled, u.locked_until, u.created_at,
      coalesce(array_agg(DISTINCT r.role_code) FILTER (WHERE r.role_code IS NOT NULL), '{}') AS roles
    FROM users u LEFT JOIN user_roles r ON r.user_id = u.id GROUP BY u.id ORDER BY u.created_at`;
  const shops = await sql`SELECT s.owner_user_id, s.business_name, s.status, st.name AS store FROM sellers s LEFT JOIN stores st ON st.seller_id = s.id`;
  const [orders] = await sql`SELECT count(*)::int AS n FROM orders`;
  const [products] = await sql`SELECT count(*)::int AS n FROM products`;
  console.log(`Accounts: ${users.length}   Orders: ${orders.n}   Items: ${products.n}`);
  // pilot cities and their recent changes (read only), so "the switch does not stay on" can be checked
  const pilots = await sql`SELECT slug, is_visible, launch_state, checkout_enabled, local_shopping, seller_self_delivery, store_pickup
    FROM cities WHERE slug IN ('khairpur-tamewali','bahawalpur','hasilpur') ORDER BY sort_order`;
  for (const c of pilots) console.log(`City ${c.slug}: shown=${c.is_visible} launch=${c.launch_state} orders=${c.checkout_enabled} local=${c.local_shopping}`);
  const changes = await sql`SELECT a.created_at, a.action, a.after->>'checkout_enabled' AS orders, a.after->>'launch_state' AS launch, c.slug
    FROM audit_logs a LEFT JOIN cities c ON c.id::text = a.entity_id::text WHERE a.action LIKE 'city%' ORDER BY a.created_at DESC LIMIT 10`;
  for (const a of changes) console.log(`  change ${new Date(a.created_at as string).toISOString()} ${a.action} ${a.slug ?? ''} orders=${a.orders ?? '-'} launch=${a.launch ?? '-'}`);
  if (!changes.length) console.log('  no city changes saved yet');
  // stuck database work (a save that never finishes waits on these)
  const stuck = await sql`SELECT state, now() - xact_start AS age, wait_event_type, left(query, 60) AS q FROM pg_stat_activity
    WHERE datname = current_database() AND pid <> pg_backend_pid() AND (state = 'idle in transaction' OR wait_event_type = 'Lock')
    ORDER BY xact_start LIMIT 10`;
  for (const x of stuck) console.log(`  stuck: ${x.state} for ${x.age} wait=${x.wait_event_type ?? '-'} ${x.q}`);
  if (!stuck.length) console.log('  no stuck database work');
  const keep = await staffIds();
  for (const u of users) {
    const roles = (u.roles as string[]).join(', ') || 'customer';
    const staff = keep.has(u.id as string);
    const shop = shops.filter((s) => s.owner_user_id === u.id).map((s) => `shop "${s.store ?? s.business_name}" (${s.status})`).join('; ');
    console.log(`- ${staff ? 'STAYS (staff/system)' : 'non-staff'} | ${roles} | ${u.full_name} | ${maskPhone(u.phone as string)} ${maskEmail(u.email as string)} | made ${(u.created_at as Date).toISOString().slice(0, 16)} | authenticator ${u.mfa_enabled ? 'linked' : 'not linked'}${u.locked_until ? ' | locked' : ''}${shop ? ' | ' + shop : ''}`);
  }
}

async function resetAdmin() {
  const pw = process.env.ADMIN_PASSWORD ?? '';
  if (!pw) throw new Error('Secret STAGING_ADMIN_PASSWORD is empty');
  checkPasswordStrength(pw);
  if (pw.length < 10) throw new Error('For the Super Admin, use a password of at least 10 characters.');
  const admins = await sql`SELECT u.id, u.email, u.phone FROM users u JOIN user_roles r ON r.user_id = u.id AND r.role_code = 'super_admin'`;
  if (admins.length !== 1) throw new Error(`Expected exactly one Super Admin, found ${admins.length}; nothing changed.`);
  const id = admins[0].id as string;
  const resetMfa = process.env.RESET_MFA === 'true';
  const hash = await hashPassword(pw);
  await sql.begin(async (tx) => {
    await tx`UPDATE users SET password_hash = ${hash}, failed_login_count = 0, locked_until = NULL WHERE id = ${id}`;
    if (resetMfa) await tx`UPDATE users SET mfa_enabled = false, mfa_secret_enc = NULL WHERE id = ${id}`;
    await tx`UPDATE sessions SET revoked_at = now() WHERE user_id = ${id} AND revoked_at IS NULL`;
    await tx`INSERT INTO audit_logs (actor_id, action, entity_type, entity_id, reason)
      VALUES (${id}, 'super_admin.owner_reset', 'user', ${id}, ${resetMfa ? 'Owner reset the password and authenticator from GitHub' : 'Owner reset the password from GitHub'})`;
  });
  console.log(`Super Admin (${maskEmail(admins[0].email as string) || maskPhone(admins[0].phone as string)}): password set from the GitHub secret, lock cleared, old sessions logged out${resetMfa ? ', authenticator removed (scan a new QR code at next login)' : ''}.`);
}

async function refresh() {
  const staff = await staffIds();
  if (!staff.size) throw new Error('No staff account found; refusing to remove anything.');
  const [orders] = await sql`SELECT count(*)::int AS n FROM orders`;
  if (orders.n > 0) throw new Error(`${orders.n} order(s) exist. Orders are kept as records, so nothing was removed.`);
  const users = (await sql`SELECT id, full_name FROM users`).filter((u) => !staff.has(u.id as string));
  await sql.begin(async (tx) => {
    for (const { id } of users) {
      for (const { id: sid } of await tx`SELECT id FROM sellers WHERE owner_user_id = ${id}`) {
        const [mv] = await tx`SELECT count(*)::int AS n FROM inventory_movements m JOIN product_variants v ON v.id = m.variant_id JOIN products p ON p.id = v.product_id WHERE p.seller_id = ${sid}`;
        if (mv.n > 0) throw new Error('A shop has items with stock history, which is kept as a record; nothing was removed.');
        await tx`DELETE FROM products WHERE seller_id = ${sid}`;
        for (const { storage_key: k } of await tx`SELECT storage_key FROM media_assets WHERE owner_seller_id = ${sid}`)
          await tx.savepoint((sp) => sp`DELETE FROM media_blobs WHERE storage_key = ${k}`).catch(() => {});
        await tx`DELETE FROM media_assets WHERE owner_seller_id = ${sid}`;
        for (const t of ['stores', 'seller_delivery_settings', 'seller_documents', 'user_roles'])
          await tx.savepoint((sp) => sp.unsafe(`DELETE FROM ${t} WHERE seller_id = $1`, [sid])).catch(() => {});
        await tx`DELETE FROM sellers WHERE id = ${sid}`;
      }
      for (const t of ['sessions', 'security_events', 'notification_preferences', 'notifications', 'user_roles', 'carts', 'addresses'])
        await tx.savepoint((sp) => sp.unsafe(`DELETE FROM ${t} WHERE user_id = $1`, [id])).catch(() => {});
      await tx`DELETE FROM users WHERE id = ${id}`;
    }
  });
  console.log(`Removed ${users.length} non-staff account(s) with their shops. Staff accounts kept: ${staff.size}.`);
}

const run = action === 'list' ? list : action === 'reset-admin' ? resetAdmin : action === 'refresh' ? refresh : null;
if (!run) { console.error(`Unknown ACTION ${action}`); process.exit(1); }
run().then(() => action !== 'list' ? list() : undefined)
  .catch((e) => { console.error(e.message); process.exitCode = 1; })
  .finally(() => sql.end());
