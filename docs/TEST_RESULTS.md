# Test Results

> 2026-12-26 noon: outside.test.ts (5) and scripts/e2e/email-flow.py pass with stand-ins. **Not tried with a real key** of any of the five companies; the requests follow their documentation.

> 2026-12-26 midday: google.test.ts (7) and scripts/e2e/google-flow.py pass **with a stand-in for Google on the test machine**. Not tried: the real Google and a real email, because the keys do not exist yet.

> 2026-12-26 morning: new staff.test.ts (5), scripts/e2e/staff-flow.py, apps-csp.py and the PDF part of offers-flow.py pass in a real browser. Not tried: the PDF button inside the installed Android apps on a phone (their own download script was run in Chrome).

> 2026-12-26: 206 server tests pass in 22 files (new: offers.test.ts 20, security.test.ts 9). Real browser: `scripts/e2e/offers-flow.py` (sign with a finger, approve, badge, amounts then switch, deal, follow, collect, coupon taken off in the
> cart, order) and joint-flow.py pass; fit-check: 427 screens, 0 problems. App 1.7.0 on an emulator (run 51848920322): analyze, tests, build, installs over 1.6.0, opens the live site. Rehearsal on a copy of the live data passed.
> Load on the 2-core test machine: 200 people at once, 426 answers a second, 95% within 1.1 s, no error; with 20,000 items every page's data within 60 ms. **Not tried:** the live site under load, a real phone, the new app screens against the new
> server (they are tested as single parts and appear only when the server has the update), a rider's one trip on the road.

> 2026-12-25 night: 177 server tests pass in 20 files (new: reminders.test.ts, 4). `scripts/e2e/fit-check.py`: 384 screens (website, shop, rider, admin; 320 to 412 px wide; English and Urdu) without anything cut off or wider than the screen; the check finds a page broken on purpose.
> `scripts/e2e/joint-flow.py` in a real browser: rider applies with two photos, the owner sees them and approves, duty on; category off and on; ring switch remembered; login with and without the tick after closing.
> On a test phone (run 51811389701): admin, seller and rider app each: ring, tap, save a file, print, no internet, logout; the admin app updated over 1.0.0 and said that the website is down. Not tried: a real phone, a real rider delivery with the new screens.

> 2026-12-24 night: 168 server tests pass in 18 files (new: admin-app.test.ts, 4; order again in courier.test.ts). In a real browser with a pretended position: town and mohalla found, a far-away customer
> gets a clear message, Hasilpur opened and closed again, a mohalla put on the map, an item added with a photo and live at once, an old order put into the cart again. Not tried: the ring on a real phone, a real printer.

> 2026-12-23 night: 164 server tests pass in 17 files (new: shop-look.test.ts, 9). In a real browser: banner, pictures, colour, notice and first item by a shop; the printed QR code
> was read back and opens that shop; switches with their warnings; settings with wrong and right values; after a start from zero on a copy of the test data, the one-time admin link, the authenticator and
> a second use of the link (refused). Rehearsal on a copy of the live data (run 51406276944): restore, upgrade and start from zero passed. Not tried: a notification on a real phone, a real printer.

Date: 2026-12-22, branch `pilot-v1`. Only checks that really ran are listed.

> 2026-12-23: 155 server tests pass in 16 files (new: chat-push.test.ts, 4; it opens a pushed message the way a phone does). The app's own tests pass with its real
> letters in both languages. In a real browser: a pushed message appears through the service worker, the page without internet appears, an order from sign-up to
> delivery, no order without an account, a question in the chat, 11 pages in 8 screen sizes and 2 languages without sideways scroll.

> Evening update: 149 server tests (new: email-login.test.ts, 6) and 21 app tests pass. The table below is from midday.

## Automatic tests of the server (Postgres 16, each file with its own new database)

| File | Passed | Failed | Skipped |
|---|---|---|---|
| access.test.ts | 2 | 0 | 0 |
| backup.test.ts | 5 | 0 | 0 |
| cities.test.ts | 7 | 0 | 0 |
| control.test.ts | 23 | 0 | 0 |
| courier.test.ts | 3 | 0 | 0 |
| hardening.test.ts | 15 | 0 | 0 |
| media.test.ts | 4 | 0 | 0 |
| official.test.ts | 11 | 0 | 0 |
| orders.test.ts | 21 | 0 | 0 |
| pilot.test.ts | 13 | 0 | 0 |
| promotions.test.ts | 8 | 0 | 0 |
| seller-manage.test.ts | 12 | 0 | 0 |
| shop-server.test.ts | 3 | 0 | 0 |
| unit.test.ts | 16 | 0 | 0 |
| **Total** | **143** | **0** | **0** |

Before this work: 101 passed. GitHub's own computer ran the same tests: CI run 51052430549 (commit f7ca05d) passed.

## Other checks

| Check | Result |
|---|---|
| Android app tests on GitHub | 16 passed |
| Android app used on an emulator on GitHub | 2 passed |
| `scripts/e2e/desk-flow.py`: 28 admin pages on phone and computer size, purchase, return, support, page, flash sale, Official Store, announcement | all steps done, no problems |
| `scripts/e2e/pilot-flow.py`: a customer without an account orders and follows the order | order OK, no errors |
| Backup, restore, wrong key, damaged file | as expected (BACKUP_AND_RECOVERY_REPORT.md) |
| `pnpm audit` | no known vulnerabilities |

## Builds

| Build | Result |
|---|---|
| Website, for Cloudflare | succeeded, 1,267 KB compressed (not uploaded) |
| API, for Cloudflare | succeeded, 263 KB compressed (not uploaded) |
| Android test APK (1.1.0, code 11) | succeeded, 55.8 MB |
| Android AAB | succeeded, but with a test signature: **not usable for the Play Store** until the upload key exists |
| Windows admin app | succeeded; its three self-tests (start, demo, shop server) are OK, run 51052428293 |

## Mandatory scenarios

| # | Scenario | Where |
|---|---|---|
| 1-2 | Customer registration, login | shop-server.test, access.test, hardening.test |
| 3-4 | Seller registration, approval | cities.test, every shop in the tests |
| 5-7 | Product creation, approval, stock | orders.test, seller-manage.test |
| 8-9 | Cart, checkout | pilot-flow.py, orders.test |
| 10 | Order from several shops | official.test, demo data |
| 11 | Stock reservation | orders.test, hardening.test |
| 12-13 | Cash order, shop delivers itself | orders.test |
| 14 | Courier order | courier.test |
| 15-17 | Cancellation, return, refund | orders.test, hardening.test, official.test |
| 18-19 | Commission, settlement | orders.test, seller-manage.test, hardening.test |
| 20-21 | Official Store purchase, profit | official.test |
| 22-23 | Cities apart, city opened | orders.test, control.test, cities.test |
| 24-28 | Permissions, settings, switches, delete and restore, audit log | control.test, access.test |
| 29-30 | Backup, restore | backup.test, scripts/restore-test.sh |
| 31 | Security authorization | access.test |
| 32 | Phone size | desk-flow.py, Android tests |
| 33 | Wrong input | seller-manage.test, unit.test |
| 34-35 | Double sending, two buyers at once | orders.test, official.test |

## Not tested

A real phone, the live site with this version, the live database's upgrade, real SMS, push or payment, a screen reader, a phone network.
