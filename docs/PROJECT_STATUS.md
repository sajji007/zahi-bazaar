# Zahi Bazaar — Project Status

> 2026-12-31, **LIVE** since about 07:45 PKT with the owner's yes (run 52887794436, backup, restore test and rehearsal first): safer delivery codes, refunds booked to the right account, care of reported reviews, urgency of help requests,
> balance sheet and cash flow, repeated transaction numbers, news when an item is back, comparison, correcting an address. Migration and seed 0032, 13 switches, 2 amounts. Browser walk: `scripts/e2e/care-flow.py`. `uptime.yml` opens the site twice an hour.
> Open: before guest checkout goes On, guests need a safe way to get the delivery code. The Windows build stops in its "internet goes and comes back" self-test (since run 52779000878); the app in use, 0.6.2, is unchanged.

> 2026-12-30, **LIVE** since 19:43 PKT with the owner's yes (run 52771378122, backup and rehearsal first): the owner's own controls. Commission page in Roman Urdu with many boxes and one Save, a rate from a later day with notice to the shops, earlier rates, free days per shop, earned / delivered / on the way;
> accounts where shops send commission (JazzCash, Easypaisa, bank; he types the numbers himself), receipt can be made compulsory; own costs and profit per month; rider pay per delivery (Rs 100, or a rider's own rate) and cash limit; auto-assign (Off);
> shop details, credit limit and items corrected by the admin with the reason sent to the shop, items can go back; sizes in the shop's first form; backup tries each step again and says when it failed (Windows app 0.6.2, on the release `test-site`). Every part has its switch.
> **LIVE** since 20:25 PKT (run 52779000878): a mohalla can be renamed and deleted in Admin > Sheher (migration 0031).
> Migration 0030, seed 0031. Browser walk: `scripts/e2e/owner-flow.py`.

> **LIVE since 2026-12-26 11:40** with the owner's yes (11:29): everything below that says "built, NOT live" up to commit b25d2e2, and the customer app 1.7.0+19 on the release `app-preview`. Deployment 51909390981, 12 of 12 checks on the live site
> passed, app run 51910172997 passed. Next: his Resend key and Google keys in Admin > Email aur Google; the five paid features stay Off.

> 2026-12-26 noon, **built, NOT live**: Admin > Settings > "Email aur Google": the owner writes the keys himself (Resend, Cloudflare, Brevo, Mailjet; one sends at a time; Google login), each is tried before it goes On. The page counts what was sent today and this month, shows what is left of the plan and warns at four fifths and at the end. Migrations 0027 and 0028, seeds 0024 and 0025.

> 2026-12-26 midday, **built, NOT live**: the owner makes staff accounts himself (name, number, password, job), can set a new password and tick every permission for one person; each person has an authenticator of his own.

> 2026-12-26 midday, **built, NOT live**: log in with Google (website and customer app), hidden until the owner's Google keys are there; forgotten password by email was there and is now walked through in a browser, waits for an email account.
> See LOGIN_SETUP.md. Migration 0026, seed 0023.

> 2026-12-26 morning, **built, NOT live**: the tax part is hidden behind one switch (Off; the owner: pilot first); the agreement can be downloaded as a PDF before and after signing; the Staff page is new (find by number, five ready jobs, own jobs, lost
> authenticator) and staff see only their own pages; office staff and city managers need the authenticator. Seeds 0021, 0022.

> 2026-12-26, **built, NOT live, waits for the owner's yes**: list A to T of NEXT_UPDATE.md on the server, website, shop, admin and customer app 1.7.0+19; the shop's agreement with a signature; NTN/STRN and the monthly tax list;
> deleting old identity papers; security tests on every address; content security policy; about a sixth of the server requests per visit. Migrations 0024 and 0025, seeds 0018 to 0020 (rehearsed on a copy of the live data, run 51849863091).
> The five features that cost the owner money (coins, friend, late, price fell, one trip) are Off and refuse to turn on until he writes the amounts in Admin > Offer aur inaam.
> Trial builds of the customer app go to the release `app-next`; people get a version only through `app-preview.yml` with publish = true.

> 2026-12-25 night, joint update, **LIVE** since 22:50 with the owner's yes (22:31), backup and rehearsal first: points 1 to 17 of NEXT_UPDATE.md. **The main address is zahi.pk** (Zahi Tech is at tech.zahi.pk; workflow `main-address.yml`, `to: tech` is the way back); deploy with `-f main_domain=zahi.pk`. bazaar.zahi.pk keeps serving the API and the older apps and leads browsers to zahi.pk. Three working apps from `apps/admin-android` (admin 1.1.0, seller 1.0.0 `pk.zahi.bazaar.seller`,
> rider 1.0.0 `pk.zahi.bazaar.rider`), customer app 1.6.0; rider applications with identity card; notification switches per person and app; a switch per category; "Login yaad rakhein"; versions (`GET /v1/apps`, page `/get`);
> the owner's app says when the website does not answer (only while that app is watching on his phone). Migrations 0021 to 0023, seeds 0013 to 0017.

> 2026-12-24 night, LIVE on bazaar.zahi.pk since 24 Dec 23:36 with the owner's yes (backup first, site check 12 of 12): the shop's page colour is the logo's orange (his wish), white only on cards; every town has its own open/close button;
> mohallas and towns can be placed on the map; "My location" chooses town and mohalla in the browser and in the app (the position is not sent to the server); "Order again" and a receipt (WhatsApp, print);
> admin on a phone: bottom bar, item cards, one form to add an item and make it live, tables as cards; items of the Official Store need no approval by the same owner.
> New: `apps/admin-android` (Zahi Bazaar Admin, pk.zahi.bazaar.admin), signed with the one app key, built and tried by `.github/workflows/admin-app.yml`. Migration 0020, seed 0011.

> 2026-12-24: Windows app 0.6.0 (release app-preview): one installer instead of installer + portable; no demo or shop server inside, no start page asking for a server; its window shows at once,
> and when the internet changes it waits and reopens the same page by itself. Checked on Windows Server 2025 (run 51610552580): installs over 0.5.0 and over itself, opens the live site. It is not code-signed, so SmartScreen warns once.
> Android: one permanent app key (see PLAY_STORE_RELEASE.md); CI needs the secret APP_SIGNING_KEY. Website change waiting for the next deploy: `offline.html` reopens by itself.

> 2026-12-24 00:15, **live** (owner approved; site check 12 of 12; then started from zero, run 51411368598, with an encrypted backup): shop banner, pictures, colour, notice and first items; share by WhatsApp and QR poster; orders of a shop with items,
> packing slip, how the customer took earlier parcels, and blocking a customer; the Official Store as its own block on the home page with the owner's items (website and app);
> one switch per module (61 switches, 8 not built), 9 kinds of news to the owner with a switch each; removing a shop; simple settings plus Advanced; admin in the shop's look.
> Fixed: news about the Official Store reached nobody, because that store belongs to a system account. The live site now has no accounts, shops, products or orders; the owner makes his admin with a one-time link.

Zahi Bazaar (زاہی بازار) · A Product of Zahi Tech · bazaar.zahi.pk · package `pk.zahi.bazaar`
Last updated: 2026-12-23. `main` is live on bazaar.zahi.pk. No paid service was activated.

## Built on 2026-12-23, live since that evening (owner approved; site check 12 of 12)

- **An order always needs an account** (owner's fixed rule). The `guest_checkout` switch refuses to turn on; the app and its demo have no guest order either.
- **Phone notifications** through the browser (Web Push), with no outside account: new order for the shop, every order step and chat messages. The server makes
  its own key pair on first use and keeps it encrypted. Before this nobody was told about a new order in the Official Store; now its staff are.
- **Chat between customer and shop** on the website and in the app, with "Ask the shop" on items, shops and orders. Off/on: switch `chat`.
- **New look, chosen by the owner from four samples (3 and 1):** solid colour blocks with 3D pictures (Fluent Emoji, MIT) on the front page, plain white elsewhere,
  dark colours for the shop pages (website), an order road with a moving truck. App 1.3.0 has the same look (light colours only).
- **English first** for new visitors on the website and in the app (seed `0009`); a language somebody already chose stays.
- Migration `0018_push_and_chat.sql` adds four tables and changes no existing one; seed `0008` turns chat on.

## LIVE since 2026-12-22, evening

The owner approved it and this version runs on bazaar.zahi.pk. Before the change: encrypted backup, restored and opened again, upgrade tried on a copy with the
same numbers before and after. After it: the browser check passed twice, 12 of 12 steps, without a server error. An old fault was found and fixed on the way:
the database allows 15 connections and Cloudflare opened more, so now and then a page answered "500".
Every deploy now repeats the backup, the restore test and the rehearsal first, and stops if one fails.

## Update, evening of 2026-12-22

- **Login by email.** New accounts need an email and a mobile number; older mobile-number accounts still work and can add an email. A 6-digit code by email
  confirms the address and sets a new password. Sending needs the owner's free email account (PENDING_OWNER_DECISIONS 5b); without it the site offers WhatsApp.
- **Separate staff door** at `/admin/login`: the server refuses customers there, and refuses staff on the shop's login page.
- **Admin has three rooms:** Settings (opens first), Mera Official Store, Bazaar ka kaam (other shops' approval, orders, returns, money). Nothing was removed.
- **Marketplace look** for website and app 1.2.0: sliding banners, shortcuts, countdown, endless product list, search help, "Buy now", similar items, order groups.
- Checked: 149 server tests, 21 app tests, 11 pages in 8 screen sizes and 2 languages without sideways scroll, browser walks for every login path.

## Now

| | |
|---|---|
| Requirements checked | 348: 306 complete, 36 partial, 3 not built, 2 blocked, 1 not applicable ([list](MASTER_REQUIREMENTS_AUDIT.md), [gaps](FEATURE_GAP_ANALYSIS.md), [by module](MODULE_COMPLETION_MATRIX.md)) |
| Defects | 25 found, 25 fixed ([list](BUG_FIX_REPORT.md)) |
| Tests | 143 of 143 server tests, 16 app tests, 2 on the emulator, browser walks ([results](TEST_RESULTS.md)) |
| Builds | website, API, Android APK, Windows app succeed; the Play Store file waits for the upload key |
| Backup | restore tried and passed ([report](BACKUP_AND_RECOVERY_REPORT.md)) |
| Next | the owner's answers in [PENDING_OWNER_DECISIONS.md](PENDING_OWNER_DECISIONS.md), then going live |

Other reports: [security](SECURITY_AUDIT_REPORT.md), [database](DATABASE_AUDIT_REPORT.md), [speed](PERFORMANCE_AUDIT_REPORT.md), [what was built](IMPLEMENTATION_REPORT.md).

**Everything below is the history of earlier stages.** Numbers there were true on their own dates.

## Pilot update, 2026-12-22 (branch `pilot-v1`)
Everything here uses only free services: no SMS, no payment gateway.

| Area | What changed | How it was checked |
|---|---|---|
| Home delivery | Customers choose their area; item page and cart show each shop's real choices (`POST /v1/delivery-options`). Before this, shops with per-area delivery showed only "Store pickup", and shops without pickup were not listed at all | API tests + `scripts/e2e/pilot-flow.py` |
| Orders without an account | Order number + mobile number opens the order with its delivery code (`POST /v1/orders/track`). When Guest Checkout is off, the cart asks for an account first | API tests + browser run |
| Forgotten password | Admin → Log aur riders makes a one-time code; staff send it to the account's own number on WhatsApp; `/forgot` sets the new password | API tests + browser |
| Riders | Added by mobile number, chosen by name on an order | API tests + browser |
| Account deletion | In the app, at `/delete-account`, and completed by staff (personal details removed, order records kept) | API tests |
| Search | Small spelling mistakes and common Roman Urdu words | API tests + browser |
| Policies | Real first texts for Privacy, Terms and Returns; edit and approve in Admin → Policies | API tests |
| Website design | `apps/web/app/shop.css`: awning front, phone menu, order steps, Urdu and English throughout | Browser at phone size |
| Android app 1.0.0 | New five-tab app; demo and shop-server tools only in test builds. `App preview` workflow builds it and uses it on an emulator | Flutter tests + emulator |

Before Play Store: make the upload key (docs/PLAY_STORE_RELEASE.md step 2), approve the Privacy page, fill in the listing (docs/play-store/LISTING.md).

## Done (built and tested)
| Area | What exists | Evidence |
|---|---|---|
| Database | 9 SQL migrations, 98 tables, RLS lock-down, seeds (roles, permissions, PK geography, Khairpur Tamewali pilot, Bahawalpur and Hasilpur coming soon, flags, categories, chart of accounts, legal templates, settings registry) | Applied to fresh Postgres 16; restore test counts 98 tables |
| Backend API | Hono/TypeScript, Workers-compatible (`src/worker.ts`) plus Node server; 207 routes across public, auth, customer, seller, media, rider, admin | `tsc --noEmit` clean; 59/59 tests |
| Auth & security | Phone/email + password (PBKDF2), JWT access + rotating refresh tokens, TOTP MFA required for Super Admin and Finance, re-auth for sensitive actions, lockout after failed logins, field encryption (AES-GCM), RBAC with city-scoped grants, security headers, CORS allow-list, CSV formula neutralising | unit + control tests |
| Cities | City launch states, checkout and seller-registration switches per city; KPT `pilot_preparation` with seller registration ON; Bahawalpur/Hasilpur coming soon | orders test "checkout stays closed while the pilot city is not open" |
| Sellers & catalog | Seller registration, documents (private), verification, stores, products/variants, moderation, inventory with reservations | orders + media tests |
| Checkout & orders | Multi-seller cart, four delivery methods (seller delivery, Zahi rider, courier, store pickup), COD, idempotent order placement, stock race safety, state machine, delivery confirmation codes, cancellation, failed delivery | orders tests incl. concurrency and idempotency |
| Finance | Commission rules with precedence and history, double-entry ledger (always balanced), seller commission payments verified by finance, settlements (maker-checker), refunds with commission reversal, rider COD handover | orders tests |
| Official Store | Platform store with permanent id `a0000000-0000-4000-8000-000000000002`, default name "Zahi Bazaar Official", fully editable (name, logo, banner, description, colours, badge, homepage position, active) with Save Draft / Preview / Publish / Restore Default | 5 control tests |
| Universal admin control | Settings Center (19 sections, 50 settings with explanations, city/seller/category overrides, history), versioned config documents (branding, website header/footer/menus/announcement, homepage builder, official store) with draft/preview/publish/history/rollback/restore default, Feature Manager (29 features, global/city/seller/category/platform/role scopes, dependency checks, maintenance mode, backend enforcement), custom roles, audit log with rollback, Trash Bin with dependency checks and protected records | 22 control tests |
| Media | Secure upload (content sniffing, SVG refused, size limits, private seller documents, public product/store images), R2-ready bucket binding, dev disk storage | 4 media tests |
| Backups | `scripts/backup.sh` (pg_dump, AES-256 encryption, SHA-256, off-site copy verified) and `scripts/restore-test.sh` (restore into scratch DB, table count, ledger balance, migration count) | Real runs: backup OK, restore test PASSED, tampered file and wrong key correctly FAILED |
| Branding assets | Approved ZB cart logo kept as master; favicons, PWA icons, Play Store 512 icon, adaptive launcher icons (with safe-zone padding, round/square/squircle masks previewed), monochrome icon, Android 12+ splash | Files in `brand/generated`, `apps/web/public/brand`, `apps/mobile/android/app/src/main/res` |

## Added 2026-12-15
| Area | What exists | Evidence |
|---|---|---|
| Demo data | `pnpm --filter ./apps/api seed-demo`: KPT soft launch, 5 areas, 4 demo shops, 20 products (incl. 2 Official Store), 2 demo customers with addresses, 3 orders; idempotent; refused in production | run locally on a fresh DB |
| Staging workflow | `.github/workflows/staging.yml` (manual only): migrations, first admin, demo data, Hyperdrive, API + website Workers on free `workers.dev`, demo APK and Windows app pointed at staging | YAML checked; not run (needs owner secrets) |
| App offline message | Android app shows a bilingual "could not reach the server" card with Try again instead of a raw exception | Flutter test on CI |
| Windows admin app | `apps/desktop` Electron app (installer + portable exe), server address setting, opens Super Admin / Settings / Seller Center, offline page, same-origin navigation only | built on windows-latest, self-test passed |
| Offline demo mode | Android: Start demo on the first screen, browse/cart/checkout/orders offline from captured demo data, DEMO strip, Leave demo. Windows: Demo mode runs the real API + PGlite + website on 127.0.0.1 with the demo data and a demo Super Admin; Reset/Leave demo (docs/DEMO_MODE.md) | Flutter tests + Windows demo self-test on CI |
| Shop server (WiFi) | Windows app "Shop server" mode: real API + PGlite database + website on the owner's PC, shared on the WiFi at `http://<PC address>:47810` (QR code, firewall help), first Super Admin setup page, open KPT for orders with areas, photos stored on the PC, data folder + backup note (docs/SHOP_SERVER.md). Android app: Account → Shop server (WiFi), blue strip, debug APK allows http on the WiFi only | API tests (first admin, open city), local run over the LAN address, Windows shop self-test on CI |
| Product pictures | 20 illustrated demo pictures (`db/seed/demo-images`), uploaded through the real media API by seed-demo; shown on web cards/product pages and in the Android demo | local run: every upload 201, `/media/...` 200 image/jpeg |
| Cloud + PC control room | Cloud + control-room way of working (docs/CLOUD_SETUP.md): cloud (Workers + Supabase free) holds website, app server, photos, orders; Windows app is the control room with notifications every minute for new orders/sellers/products, daily full backup (data + photos) to `D:\Zahi Bazaar Backup`, restore into the PC shop server, and moving photos to R2 later. Photos without R2 are kept in the database (migration 0009); website shrinks big photos before upload; edge cache for photos | 5 API tests (alerts, backup with the Windows app's own backup code, restore into a fresh database, photos in the database then moved to R2); restore also run into PGlite (the Windows runtime's database) locally |
| Website design v2 | New header (top bar, search, city, cart), category bar, hero, category tiles, trust strip, store cards, product cards with placeholders, footer | `tsc` clean; CI screenshots job `web-preview` |

## Built, unverified
| Area | Status | Why unverified |
|---|---|---|
| Website (Next.js 15) | Customer storefront (city picker, coming-soon, homepage sections, search, product, store, cart, COD checkout, orders with codes, Urdu/English RTL), Seller Center, Super Admin and City Manager portal (dashboard, settings, features, config/homepage builder, official store editor, roles, audit, trash, sellers, products, orders, finance, cities, backups), rider PWA page, legal pages, robots/sitemap | `tsc` clean and `next build` succeeds (31 routes). Pages returned HTTP 200 from a local server and the API answered the web origin, but **no click-through test in a real browser** was possible here (no browser available). |
| Android app (Flutter) | Customer app: city picker, search grid, product with delivery options, local cart, COD checkout with idempotency key, login/register, orders with confirmation code, Urdu/English; launcher icons, splash, signing config, deep link, cleartext traffic off | **Compiles on GitHub CI** (Flutter stable 3.50.3): analyzer clean of errors, 2 Flutter tests pass, debug APK builds. Inside the APK: package `pk.zahi.bazaar`, label "Zahi Bazaar", adaptive launcher icon + round icon + all density icons and splash images present. **Not yet run on a phone or emulator**, and no release (signed) build yet. |
| Cloudflare Worker entry | `wrangler.toml` and `src/worker.ts` exist | Not deployed (needs account and approval). |

## Notes against the admin-control request
- The request listed 23 Settings Center areas. 19 are sections inside the Settings Center; branding, website/homepage, official store,
  features and roles have their own versioned screens (see ADMIN_CONTROL_MATRIX.md). Commission and fee rules are managed through the
  API with full history; their dedicated admin screens are basic.
- First Super Admin is created with `pnpm --filter ./apps/api create-super-admin` (tested on a fresh database: creates once, refuses a second time).

## Pending / needs the owner
- Online site on free plans: the owner adds the GitHub secrets (Supabase Session pooler URL, Cloudflare API token, admin
  password, and demo password if demo shops are wanted) and runs "Staging (test site)" (see CLOUD_SETUP.md). Photos stay in
  the database until he decides on R2 (needs a payment method on Cloudflare).
- Credentials: Supabase connection string, Cloudflare account, R2 keys, SMS/OTP provider, Firebase (FCM), courier API accounts, payment gateways (later), Play Console account and upload keystore.
- Lawyer review of legal templates (terms, privacy, seller agreement, returns) before launch.
- Not built yet: push notifications delivery (FCM), SMS sending, courier API integrations, online payments, live GPS, chat, referral/loyalty, sponsored products, seller and rider native apps (rider uses the web page), automated email. Feature flags for these exist and stay OFF.

See TEST_REPORT.md for exact numbers and KNOWN_LIMITATIONS.md for gaps.

## Play Console, 26 Dec 2026 (customer app, nothing sent to Google yet)
Saved: privacy link, ads, government, financial, health, category, store texts, icon, banner, data safety answers, closed test for Pakistan with the owner's existing list of 21 testers.
Also saved: reviewer login (entered by the owner), target age 18 and over, content rating, trader status (yes). All declarations are complete.
Public contact saved: zahitech.official@gmail.com, zahi.pk.
SENT TO GOOGLE FOR REVIEW 2026-12-26 15:20 with the owner's yes: closed test, release 20 (1.7.1), Pakistan, 21 testers. The testers' link appears after approval. Next: Seller and Rider apps (own listings, same app key, Admin stays off Play).
Block a shop in the chat (customer side) and the final privacy page: LIVE 2026-12-26 with the owner's yes (14:13), site check 12 of 12, app 1.7.1 published. The rating form is being answered again with "block: Yes"; it waits for the owner's tick on the terms.
Play Console signs with OUR app key since 2026-12-26 (given with the owner's yes, locked with Google's PEPK; fingerprint compared, same as signing-fingerprint.txt). The one-time workflow was removed. The locked file is still in a draft release "Locked key for Play Console (delete after use)": the owner has to delete it (this session may not). Rating form answered again with "block: Yes".

## Play Store, 26 Dec 2026, 16:15
Customer app: Google approved it the same day; closed test is live. Join: https://play.google.com/apps/testing/pk.zahi.bazaar (12 testers for 14 days, then production access).
Seller (app 4975374853419751320, track 4700993171173375429) and Rider (app 4975326251055999831, track 4700970853235199891): created in Play Console with the owner's instruction to do the ticks as well (program policies, export laws, IARC terms). Listing, forms, Pakistan, 21 testers, same signing key as the customer app (fingerprint compared), version 10 (1.1.0) uploaded. NOT SENT yet: the reviewer's login has no password (owner types it) and the test shop / test rider do not exist yet.
Play builds: build type "play" in apps/admin-android (target 36, no foreground service, no battery question; news every minute while open, about every 15 minutes otherwise by JobScheduler; rider without location). The direct APKs stay as they were. Emulator Android 14 and 16: all passed (run 51936664545).
Privacy page 0027 (names all three apps): on pilot-v1, NOT live, waits for the owner's yes.
