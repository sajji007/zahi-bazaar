# Development Plan

## Phase 1 — Foundation (done in sandbox)
Database, API, security, cities, sellers, catalog, checkout, orders, four delivery methods, COD, finance ledger, commission,
settlements, returns/refunds, official store, universal admin control (settings, config versions, features, roles, audit, trash),
media upload, backups, website portals, Android customer app source, branding assets. 59 automated tests passing.

## Phase 2 — Before the Khairpur Tamewali pilot (needs owner)
1. ~~GitHub private repo and CI~~ — done 2026-12-15; CI builds the APK and runs all tests. Next: try the APK on a phone.
2. Approve and create Supabase (Pro recommended), Cloudflare Worker, Hyperdrive, R2 buckets; deploy to a staging subdomain first.
3. Create the first Super Admin; enrol MFA; set support phone/email/WhatsApp in Settings Center.
4. Browser click-through testing of storefront, Seller Center, admin and rider page on phone and desktop; fix issues.
5. Choose an SMS provider for OTP; add its key as a Worker secret; turn on phone OTP.
6. Lawyer review of legal templates; set tax and commission with an adviser.
7. Onboard first sellers in KPT, verify documents, approve products; recruit riders if `zahi_rider_network` is used.
8. Play Console account, upload keystore, internal testing track.
9. KPT → `soft_launch`, checkout ON for KPT only.

## Phase 3 — After pilot
FCM push notifications, courier API integration, online payments (JazzCash/Easypaisa/cards through a gateway), shared rate-limit
store, TOTP replay protection, live GPS for riders, seller and rider Android apps, search improvements (Urdu), referral and loyalty,
sponsored products, then Bahawalpur and Hasilpur (`coming_soon` → `pilot_preparation`).
