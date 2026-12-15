// One-off: creates the first Super Admin. Refuses if one already exists (further admins are added in Admin → Roles).
// Usage: DATABASE_URL=... ADMIN_EMAIL=owner@example.com ADMIN_NAME="Owner" ADMIN_PASSWORD='...' pnpm create-super-admin
// The password is read from the environment so it never appears in code or the repo. MFA enrolment is forced at first login.
import { createSql } from './client';
import { configurePasswordHashing, hashPassword } from '../lib/crypto';
import { checkPasswordStrength } from '../services/auth';

const { DATABASE_URL: url, ADMIN_EMAIL: email, ADMIN_NAME: name, ADMIN_PASSWORD: password } = process.env;
if (!url || !email || !name || !password) { console.error('DATABASE_URL, ADMIN_EMAIL, ADMIN_NAME and ADMIN_PASSWORD are required'); process.exit(1); }
const sql = createSql(url, { max: 1 });
configurePasswordHashing(process.env.APP_ENV ?? 'production', process.env.PASSWORD_HASH_ITERATIONS);
(async () => {
  checkPasswordStrength(password);
  const [existing] = await sql`SELECT 1 FROM user_roles WHERE role_code = 'super_admin'`;
  if (existing) throw new Error('A Super Admin already exists. Add more admins from Admin → Roles.');
  await sql.begin(async (tx) => {
    const [u] = await tx`INSERT INTO users (email, full_name, password_hash, preferred_locale)
      VALUES (${email.trim().toLowerCase()}, ${name.trim()}, ${await hashPassword(password)}, 'en') RETURNING id`;
    await tx`INSERT INTO user_roles (user_id, role_code) VALUES (${u.id as string}, 'super_admin')`;
    await tx`INSERT INTO audit_logs (actor_id, action, entity_type, entity_id, reason) VALUES (${u.id as string}, 'super_admin.bootstrap', 'user', ${u.id as string}, 'First Super Admin created from the command line')`;
  });
  console.log('Super Admin created. Sign in at /login and set up the authenticator app (MFA) when asked.');
})().catch((e) => { console.error(e.message); process.exitCode = 1; }).finally(() => sql.end());
