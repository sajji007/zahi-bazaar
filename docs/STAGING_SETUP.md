# Staging (test site) setup — free plans only

For the full cloud + Windows control room set-up (backups, notifications, photos), see CLOUD_SETUP.md.

The test site runs on free plans: a Supabase free database and Cloudflare Workers free `*.workers.dev` addresses.
Nothing here buys anything. Anyone who has the link can open a `*.workers.dev` address, so the owner gives a clear
go-ahead before the first deploy. The proper domain `bazaar.zahi.pk` comes later.

## What the owner sets up (once)

1. **Supabase (free):** create a project (region close to Pakistan, e.g. Singapore or Mumbai) and keep its database
   password. In the project, open **Connect** and copy the **Session pooler** connection string, then put the password into
   it. The direct `db.<ref>.supabase.co` address does not work from GitHub (no IPv6), and the workflow refuses it.
2. **Cloudflare API token:** My Profile → API Tokens → Create Token → template **Edit Cloudflare Workers**, then add one
   more permission: **Account → Hyperdrive → Edit**. Limit it to the Zahi Tech account.
3. **GitHub repository secrets** (repo `sajji007/zahi-bazaar` → Settings → Secrets and variables → Actions):
   | Secret | Value |
   |---|---|
   | `STAGING_DATABASE_URL` | the Session pooler string from step 1 |
   | `CLOUDFLARE_API_TOKEN` | the token from step 2 |
   | `STAGING_ADMIN_PASSWORD` | first Super Admin password on the test site, 12+ characters |
   | `STAGING_DEMO_PASSWORD` | one password for all demo shop and customer accounts, 10+ characters |
   | `CLOUDFLARE_ACCOUNT_ID` | optional, only if the token can see more than one account |

Secrets are typed into GitHub by the owner only, never sent in chat.

## Running it

Actions → **Staging (test site)** → Run workflow, with the Super Admin email. The workflow:

1. checks the secrets and finds the Cloudflare account and its free `workers.dev` subdomain;
2. runs the database migrations, creates the first Super Admin (once) and, if `demo_data` is ticked, the demo data (once);
3. creates or updates the Hyperdrive config `zahi-bazaar-staging` (caching off);
4. deploys the API Worker `zahi-bazaar-api-staging` and the website Worker `zahi-bazaar-web-staging`
   (it never touches any other Worker on the account), and generates the API's own secrets as Worker secrets on the first run;
5. checks `/health` and the main pages, and writes both addresses to the run summary;
6. (no Android app any more: that comes only from the app-preview build, always with the one app key) builds the **Windows admin app**
   pointed at the staging website (artifact `zahi-bazaar-admin-windows`).

## Demo accounts (password = `STAGING_DEMO_PASSWORD`)

| Who | Phone |
|---|---|
| Demo Customer Ahmed | 03000000001 |
| Demo Customer Sana | 03000000002 |
| Demo Kiryana Store owner | 03000000011 |
| Demo Mobile Zone owner | 03000000012 |
| Demo Fashion House owner | 03000000013 |
| Demo Home Store owner | 03000000014 |

Khairpur Tamewali is opened in `soft_launch` with five areas; 18 shop products and 2 Official Store products; three orders
(new, confirmed and preparing, delivered). All demo text says "Demo". The temporary setup admin used by the seeder is
suspended at the end (no roles, no sessions, no password). The seeder refuses to run when `APP_ENV=production`.

## Free-plan limits to know

- Workers free plan: 10 ms CPU per request, so the staging API uses `PASSWORD_HASH_ITERATIONS=10000` for new passwords.
  Production always uses 100,000 and ignores this setting.
- **R2 is not enabled** (Cloudflare asks for a payment method even for the free tier). Until then photos are kept in the
  database (300 MB, 2 MB per photo), demo pictures included. Enabling R2 is the owner's decision; then run the workflow with
  `use_r2` ticked and move the photos from the Windows app (see CLOUD_SETUP.md).
- No SMS/OTP provider is set (`OTP_PROVIDER=none`): sign-up and login are by phone + password on staging.
- The Windows app is not code-signed, so Windows SmartScreen shows a warning ("More info" → "Run anyway").
