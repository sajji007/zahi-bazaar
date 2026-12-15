# Known Limitations

- **Not deployed.** Code is in the private GitHub repo only. A free-plan staging workflow is ready (docs/STAGING_SETUP.md)
  but has not run: it needs the owner's Supabase and Cloudflare secrets and his go-ahead. The domain comes later.
- **Demo APK before staging:** the APK built by CI points at `api.bazaar.zahi.pk`, which does not exist yet, so it shows a
  "could not reach the server" message with a Try again button. The staging workflow builds a demo APK pointed at the test API.
- **Staging uses 10,000 PBKDF2 rounds** for new passwords (Workers free plan CPU limit). Production is fixed at 100,000.
- **Windows admin app** is an unsigned Electron shell that opens the website's admin pages; SmartScreen warns until a
  code-signing certificate is bought.
- **Android app** builds on GitHub CI (debug APK) but has not been run on a phone yet; release signing needs the owner's keystore. Seller and
  rider use the website (rider page is a mobile web page, not a separate native app).
- **UI:** CI takes website screenshots with demo data (job `web-preview`); full click-through testing on real devices still to do.
- **OTP/SMS:** provider is configurable; only a development console provider exists. Real OTP must not be simulated in
  production, so phone OTP stays off until a provider is approved.
- **Push notifications (FCM)** not wired to a Firebase project. In-app notification records exist.
- **Courier:** manual booking and tracking numbers only; no courier API integration.
- **Online payments** (JazzCash, Easypaisa, cards) not integrated; flag OFF. COD and pay-at-pickup only.
- **Live GPS tracking, chat, referrals, loyalty, sponsored products, franchise** have flags (OFF) but no full features.
- **Media storage:** uploads need R2 buckets (`MEDIA_PUBLIC`, `MEDIA_PRIVATE`); without them the API answers
  `storage_unavailable` instead of pretending.
- **Search** uses Postgres full-text search; no typo tolerance or Urdu stemming yet.
- **Product listing** respects city and global flags; seller- and category-level overrides are enforced at checkout and in
  admin, not yet in every listing query.
- **TOTP** codes are not blocked from reuse within their 30-second window (replay protection still to add).
- **Legal pages** are draft templates, not legal advice; a lawyer must review them.
- **Tax:** rate defaults to 0% and is configurable; confirm with a tax adviser.
- **Backups:** scripts are tested locally; scheduling and off-site storage need the production host and storage credentials.
- **Account deletion:** requests are recorded but anonymisation is done by staff; no automatic job yet.
- **Rate limiting** is in memory per server instance; on Cloudflare Workers it should move to a shared store (Durable Object or KV) before launch. Login lockout and OTP limits are stored in the database and are not affected.
