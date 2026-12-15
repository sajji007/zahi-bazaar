# Online Zahi Bazaar + Windows control room (the "Lounge POS" way)

This is how Zahi Bazaar runs for real customers, the same way as the Lounge Food POS and order.loungefood.pk:

| Where | What lives there | Why |
|---|---|---|
| **Cloud** (Cloudflare Workers free + Supabase free database) | website, Android app's server, shops, products, photos, orders, customers | open 24 hours; customers and sellers never depend on the owner's PC being on |
| **Owner's Windows PC** (Zahi Bazaar Admin app) | Super Admin and Settings Center, approvals, banners, offers, uploads, reports, Windows notifications, daily full backup | the office; every change goes live on the website and app at once |

Nothing is bought. Both free plans need no card. Cloudflare R2 (for many photos) needs a card and is the owner's choice for later.

## Why the database is Postgres (Supabase) and not Cloudflare D1

The whole backend (more than 60 tables, the money ledger, settlements, stock, full-text product search, database rules that
stop wrong money entries) is built on PostgreSQL and checked by 68 automatic tests. D1 is SQLite: moving to it would mean
rewriting nearly all of that and testing it again from zero, with more risk to orders and money. Supabase's free database
(500 MB, no card) is plenty for the start, and Cloudflare reaches it through Hyperdrive (free). The website, the API and
the photos still run on Cloudflare, like the Lounge site.

## Photos without a card

Until R2 is switched on, photos are kept inside the database (up to 300 MB in total, 2 MB per photo). The website makes
big photos smaller before uploading (longest side 1600 px), so a product photo is usually 150–400 KB, which means roughly
800–2,000 photos. On Cloudflare each photo is kept in the edge cache after its first view, so the database is read once.

When it gets full (or earlier, if the owner wants): add a payment method in Cloudflare, switch on R2, run the workflow
again with **use_r2** ticked, then in the Windows app choose **Zahi Bazaar → Backups and photos → Photo storage → Move photos
to R2**. Photo links do not change. R2's free tier is 10 GB; Cloudflare charges only above it.

## What the owner sets up (once)

1. **Supabase (free, no card):** sign up at supabase.com, create a project (region Singapore or Mumbai), keep the
   database password. Open **Connect** and copy the **Session pooler** connection string; put the password into it.
2. **Cloudflare API token:** dash.cloudflare.com → My Profile → API Tokens → Create Token → template
   **Edit Cloudflare Workers**, add **Account → Hyperdrive → Edit** (and, only when R2 is switched on later,
   **Account → Workers R2 Storage → Edit**). Limit it to the Zahi Tech account.
3. **GitHub secrets** (repo `sajji007/zahi-bazaar` → Settings → Secrets and variables → Actions → New repository secret):
   `STAGING_DATABASE_URL` (step 1), `CLOUDFLARE_API_TOKEN` (step 2), `STAGING_ADMIN_PASSWORD` (first Super Admin password,
   12+ characters), `STAGING_DEMO_PASSWORD` (only if demo shops are wanted, 10+ characters).
   The owner types these into GitHub; they are never sent in chat.
4. **Run it:** Actions → **Staging (test site)** → Run workflow. Fill in the Super Admin email. Tick **demo_data** only for a
   test run with demo shops. Leave **use_r2** off until R2 is switched on. The run ends with two free addresses:
   the website `https://zahi-bazaar-web-staging.<name>.workers.dev` and the API `https://zahi-bazaar-api-staging.<name>.workers.dev`.
   Anyone with the link can open them. It never touches the other Workers on the account (zahi-khata-admin, zahi-tech-mailer).
5. **Windows app:** Start page → **Online server** → paste the website address → sign in as Super Admin and scan the QR
   code with the authenticator app. From then on:
   - new orders, sellers and products waiting for approval show as Windows notifications (checked every minute);
   - every day a full backup (all data + every photo) is copied to **D:\Zahi Bazaar Backup** (or Documents when there
     is no D drive; change it under Backups and photos → Choose the backup folder). The last 14 days are kept; each photo
     is stored once. The backup needs the Super Admin to be signed in in the app; if not, a notification asks for it.
6. **Own domain (test site):** run "Staging (test site)" with `web_domain=bazaar.zahi.pk` and `api_domain=bazaar-api.zahi.pk`.
   The workflow adds, for those two names only, a proxied DNS record (AAAA `100::`) and a Worker route, so they use
   zahi.pk's usual Cloudflare addresses (Workers custom domains share the workers.dev address, which some home
   networks in Pakistan reset). The token needs, for zone zahi.pk only: Zone Read, DNS Edit, Workers Routes Edit.
   No other zahi.pk record or route is touched.

## Backups

- Format: one folder per day, `2026-12-15_0900/manifest.json` + `tables/*.jsonl`, and `media/` shared by all days.
  Every file is checked against its size and SHA-256 while copying; a failed copy is removed and retried next hour.
- **Restore into the shop server on this PC:** Backups and photos → Restore a backup… The online site is not changed. The PC's
  old shop data is moved aside (renamed, not deleted). After a restore, staff set up their authenticator again (new QR code),
  because the cloud's encryption key never leaves the cloud.
- Restoring a backup back into the cloud database is done with `pnpm --filter ./apps/api restore-backup <folder>` by a
  developer, with the owner's go-ahead (it replaces the data in that database).
