> Older record. The current results are in [TEST_RESULTS.md](TEST_RESULTS.md).

# Test Report

Run date: 2026-12-14 (sandbox) and 2026-12-15 (GitHub Actions CI), development sandbox, Postgres 16 (local), Node 22. Each test file uses its own fresh database with all
migrations and seeds applied.

## Summary
| Suite | Passed | Failed | Skipped |
|---|---|---|---|
| API unit (`test/unit.test.ts`) | 14 | 0 | 0 |
| API orders/finance (`test/orders.test.ts`) | 20 | 0 | 0 |
| API admin control (`test/control.test.ts`) | 22 | 0 | 0 |
| API media (`test/media.test.ts`) | 4 | 0 | 0 |
| API shop server (`test/shop-server.test.ts`: first Super Admin, open city) | 3 | 0 | 0 |
| API cloud backup (`test/backup.test.ts`: alerts, backup with the Windows app's code, restore, photos in database then R2) | 5 | 0 | 0 |
| Flutter app (`apps/mobile/test`, on GitHub CI; offline demo + shop-server address tests) | 8 | 0 | 0 |
| Windows admin app self-test (GitHub CI, windows-latest) | 1 | 0 | 0 |
| Windows offline demo self-test (GitHub CI, windows-latest) | 1 | 0 | 0 |
| Windows shop server self-test over the network address (GitHub CI, windows-latest) | 1 | 0 | 0 |
| **Total automated** | **79** | **0** | **0** |

Latest (2026-12-15, commit ec1b516, cloud + Windows control room): CI run 49495732019: `api` 68/68 API tests passed (5 new in
`backup.test.ts`), `web-preview` passed, `android` 8 Flutter tests passed and debug APK built. Windows run 49495731884 (app 0.3.0):
`SELF-TEST OK`, `DEMO SELF-TEST OK ... withPictures=20`, `SHOP SELF-TEST OK ... adminLogin=200 superAdmin=true`. Also run locally:
a backup restored into PGlite (the Windows app's own database): 713 rows, 20 photos, 0 missing, demo customer login 200.
Not run: the workflow against a real Supabase + Cloudflare account (needs the owner's secrets), the daily backup and
notifications on the owner's own PC.

Earlier (2026-12-15, commit 86cc3cb): CI run 49482953235: `api` 63/63 API tests passed, `web-preview` 13 screenshots with product
pictures and cart, `android` analyze (13 infos, no warnings or errors), 8 Flutter tests passed, debug APK built. Windows run 49482953352:
`SELF-TEST OK`, `DEMO SELF-TEST OK ... products=20 withPictures=20 picture=image/jpeg`, `SHOP SELF-TEST OK ... lan=10.1.0.103 home=200
mode=server demoInfo=404 adminLogin=200 superAdmin=true mfaNeeded=true areas=2 register=201`. Not run: the app on a real phone,
and the shop server on the owner's own PC and WiFi.

GitHub Actions CI (run 49461186693, commit 21c6d5d): job `api` (install, API typecheck, 59 API tests against Postgres 16, web
typecheck, web build) **passed**; job `android` (flutter analyze, flutter test, debug APK build, APK inspection) **passed**.

Latest (2026-12-15): `cd apps/api && npx vitest run` → `Test Files 4 passed (4) · Tests 60 passed (60)` (new: the Flash Sale filter returns only discounted items; lowering the
password-hashing cost is allowed only outside production, never below 10,000, and old hashes still verify).
CI run 49466145402 (commit 42ca88b): `api` passed; `android` passed (flutter analyze, 3 Flutter tests incl. the new friendly
offline-message test, debug APK). Windows run 49466145459: installer and portable exe built; self-test printed
`SELF-TEST OK: title="Zahi Bazaar Admin – Server address" bridge=function`.

Demo data (`seed-demo`), run locally on a fresh database: "Demo data ready: 4 shops, 20 products, 2 customers, 3 orders"; a
second run stops with "already exists"; `APP_ENV=production` is refused. The API was then run with `wrangler dev --env staging`
against that database: `/health` OK, KPT shows `soft_launch`, search returns demo products, demo customer login returns a token.
Type checks: `apps/api` and `apps/web` `tsc --noEmit` pass. `apps/web` `next build` succeeds.

Offline demo (2026-12-15, commit after c82dab9): CI run 49474738759 `api` (60 tests), `android` (flutter analyze: 0 errors,
11 info-level deprecation notes; `7 tests passed`; debug APK) and `web-preview` passed. Windows run 49474738667: installer and
portable exe built; `SELF-TEST OK`; `DEMO SELF-TEST OK: started in 8.3s ... demoBar=yes products=20 adminLogin=true ordersToday=3`
(the packaged app started the demo backend + website, signed in as the demo Super Admin with the two-step code, read the dashboard).
Locally: the demo backend on PGlite started, demo data created, all demo logins worked; a restart kept the data.
Not run: the Android demo on a real phone, and clicking through the Windows demo by hand.

## What the tests cover
Orders and money: product visible only after store approval and moderation · checkout closed while pilot city not open ·
idempotent order placement · overselling refused · cross-seller isolation · state machine refuses invalid jumps ·
confirmation code required for delivery · balanced double-entry ledger on COD · commission payment applied only after finance
verification · return/refund reverses commission, ledger stays balanced · two buyers for the last unit: exactly one succeeds ·
cancellation releases stock · failed delivery needs a reason and posts no revenue · Zahi rider delivery with COD handover and
seller settlement · rider cannot act on another rider's job · City Manager of another city sees nothing · restricted seller
keeps existing orders · staff override needs a reason and is audited · finance adjustments need a second approver · health
check reports balanced ledger.

Admin control: official store default name and permanent id · draft does not change live store, preview, publish · restore
default · invalid branding and secrets rejected · protected default cannot be changed in DB · Settings Center sections and
explanations · validation, history and city overrides · no secrets in settings · feature dependency blocks enable · dependent
warning with force · disabled feature enforced on backend (403) · city-only override · maintenance mode stops orders and
sign-ups but not reading · soft delete, hide, restore · purge refused before retention · protected records never deleted ·
customer cannot reach admin · custom role limited to its permissions · system roles locked · City Manager scoped to own city ·
audit log with old/new value and reason · sensitive actions need recent re-auth.

Unit: integer paisa rounding and allocation · commission base and cap · state machine per delivery method · confirmation
codes · password hashing · AES-GCM tamper detection · TOTP window · JWT tampering · secret detection · preview diff · CSV
formula neutralising.

Media: file type from content · upload/dedupe/link/public serving and refusals (stranger, SVG, PDF as product image, banner by
seller, oversize, private and traversal paths) · private documents readable only by owner and reviewers · storage missing
reported as 503, not faked.

## Manual checks that were run
| Check | Result |
|---|---|
| `scripts/backup.sh` on a seeded DB | PASSED: encrypted dump, SHA-256 recorded, off-site copy verified |
| `scripts/restore-test.sh` | PASSED: 98 tables, ledger balanced, 8 migrations |
| Restore with tampered backup file | Correctly FAILED (checksum mismatch, recorded as failed) |
| Restore with wrong key | Correctly FAILED (recorded as failed) |
| Local API + website servers | `/health` ok, cities and home API respond, CORS preflight from the web origin ok, register returns tokens; 9 web pages returned HTTP 200 |

## Not run (and why)
| Item | Reason |
|---|---|
| Browser click-through of website, Seller Center and admin | No browser could run in the sandbox (download blocked). Pages build and serve, but UI flows are not clicked through. |
| Android app on a real phone/emulator, release build | CI builds and inspects the debug APK only; no device run, no signed release yet. The APK could not be downloaded into the sandbox (artifact storage host blocked); it is available on the GitHub Actions run page. |
| Store pickup end-to-end, courier booking, coupons/flash sales at checkout, reviews, support tickets, notifications, search ranking | Code exists for most; no dedicated automated test yet. |
| Real OTP/SMS, FCM push, R2 upload, Supabase/Hyperdrive, Cloudflare deploy | Need owner credentials and approval. |
| Load/performance and penetration testing | Not done. |
