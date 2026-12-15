// One-off: creates the first Super Admin. Refuses if one already exists (further admins are added in Admin → Roles).
// Usage: DATABASE_URL=... ADMIN_NAME="Owner" ADMIN_EMAIL=owner@example.com (or ADMIN_PHONE=03xxxxxxxxx) ADMIN_PASSWORD='...' pnpm create-super-admin
// The password is read from the environment so it never appears in code or the repo. MFA enrolment is forced at first login.
import { createSql } from './client';
import { configurePasswordHashing } from '../lib/crypto';
import { createFirstSuperAdmin } from './first-admin';

const { DATABASE_URL: url, ADMIN_EMAIL: email, ADMIN_PHONE: phone, ADMIN_NAME: name, ADMIN_PASSWORD: password } = process.env;
if (!url || (!email && !phone) || !name || !password) { console.error('DATABASE_URL, ADMIN_NAME, ADMIN_PASSWORD and ADMIN_EMAIL or ADMIN_PHONE are required'); process.exit(1); }
const sql = createSql(url, { max: 1 });
configurePasswordHashing(process.env.APP_ENV ?? 'production', process.env.PASSWORD_HASH_ITERATIONS);
createFirstSuperAdmin(sql, { name, email, phone, password, reason: 'First Super Admin created from the command line' })
  .then(() => console.log('Super Admin created. Sign in at /login and set up the authenticator app (MFA) when asked.'))
  .catch((e) => { console.error(e.message); process.exitCode = 1; }).finally(() => sql.end());
