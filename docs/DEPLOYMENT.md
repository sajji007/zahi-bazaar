# Deployment

**Status: not deployed** (code is in the private GitHub repo). Every step below needs the owner's account and approval. Nothing here has been run against real services.

## Local development (works today)
```
pnpm install
scripts/dev-db.sh start                       # Postgres 16 on 127.0.0.1:54329
# create a DB, apply db/migrations/*.sql then db/seed/*.sql
cp apps/api/.env.example apps/api/.env        # fill JWT_SECRET and DATA_ENCRYPTION_KEY
cd apps/api && npx tsx src/node-server.ts     # API on :8787
cd apps/web && NEXT_PUBLIC_API_URL=http://localhost:8787 npx next dev   # website on :3000
cd apps/api && npx vitest run                 # 59 tests
```

## Production plan (after approval)
1. **GitHub:** done — private repo `sajji007/zahi-bazaar` (2026-12-15); CI (`.github/workflows/ci.yml`) runs API tests, web build and Android debug build.
2. **Supabase:** create project in a nearby region; run migrations and seeds (`pnpm --filter ./apps/api migrate`); create the first Super Admin with
   `ADMIN_EMAIL=... ADMIN_NAME=... ADMIN_PASSWORD=... pnpm --filter ./apps/api create-super-admin` (refuses if one exists), then sign in and enrol MFA. Keep the service-role key out of all clients.
3. **Cloudflare:**
   - Hyperdrive config pointing at Supabase (direct connection string).
   - R2 buckets `zahi-bazaar-media-public` (served through a custom domain, e.g. `media.bazaar.zahi.pk`, set as `PUBLIC_MEDIA_BASE_URL`)
     and `zahi-bazaar-media-private` (no public access).
   - Worker `zahi-bazaar-api` from `apps/api/wrangler.toml`; secrets via `wrangler secret put JWT_SECRET` and `DATA_ENCRYPTION_KEY`;
     route `api.bazaar.zahi.pk`; set `APP_ENV=production`, `CORS_ORIGINS=https://bazaar.zahi.pk`, `OTP_PROVIDER` once approved.
   - Website: build `apps/web` for Cloudflare (OpenNext adapter) or another Next.js host; `NEXT_PUBLIC_API_URL=https://api.bazaar.zahi.pk`.
4. **DNS:** `bazaar.zahi.pk`, `api.bazaar.zahi.pk`, `media.bazaar.zahi.pk` on the zahi.pk zone. Must not change other Zahi Tech apps.
5. **Backups:** schedule `scripts/backup.sh` and monthly `restore-test.sh` on a small host or CI runner with off-site storage.
6. **Android:** owner creates Play Console account and upload keystore; `flutter build appbundle --release
   --dart-define=API_URL=https://api.bazaar.zahi.pk`; upload to internal testing first. Store listing uses
   `brand/generated/android/play-store-icon-512.png`. Not published yet; publication requires Google's review.
7. **Pilot:** Khairpur Tamewali stays `pilot_preparation` until sellers and products are ready; then set `soft_launch` and turn
   checkout on for that city only.

## Start from zero (`fresh-start.yml`)

Removes every account (Super Admin too), shop, product, order, money record, chat and picture; keeps settings, categories, cities, areas, commission, pages and switches. It cannot be undone except from the encrypted backup it takes first.
1. Make a one-time code and its hash: `CODE=$(openssl rand -base64 33 | tr '+/' '-_'); echo -n "$CODE" | sha256sum`. Only the hash goes into the workflow (its inputs are public).
2. Run the workflow with `mode=run`, `setup_hash=<hash>`, `confirm=START FROM ZERO`.
3. Give the owner `https://bazaar.zahi.pk/admin/setup#<code>`. It works once, for 72 hours, and only while there is no Super Admin. The authenticator is set up at the first login.
