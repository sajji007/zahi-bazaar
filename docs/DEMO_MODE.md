# Offline demo mode

Both apps can be tried with **no server and no internet**, using test data only. Nothing is sent anywhere, no real
orders are made, and every screen shows an orange **DEMO** strip. The real server mode is unchanged and is used as soon
as a server address is set (after staging is up).

For **real data on your own computer and phones on your WiFi**, use the shop server instead: docs/SHOP_SERVER.md.

## Android app (APK)
- On the first screen, when the server cannot be reached, tap **Start demo** ("Try the demo (no internet needed)").
- The demo opens Khairpur Tamewali with 4 test shops and 20 products. Search, product pages, cart, checkout (Cash on
  Delivery and Pickup), login, register and My Orders all work offline. Every product has an illustrated demo picture. Orders placed in the demo get a `DEMO-…` number and stay on the phone.
- Demo customers: **03000000001 (Ahmed)** and **03000000002 (Sana)**, any password (buttons on the login screen).
- Leave it with Account → **Leave demo (use the real server)**.
- The data comes from `apps/mobile/assets/demo/demo-data.json`, captured from the real API running on the same demo
  data (`apps/api/src/db/demo-fixtures.ts`). Seller and admin screens are on the website/Windows app, not in the Android app.

## Windows admin app
- First start: choose **Start demo** (or menu Zahi Bazaar → **Demo mode (offline)**; the "Could not connect" page also has
  **Use the demo instead**).
- The app starts the **real backend code** and a small PostgreSQL (PGlite) inside its own folder
  (`%APPDATA%\Zahi Bazaar Admin\demo-data`), plus the website, all on `127.0.0.1` only (ports 47810–47812).
  The first start creates the demo data (about a minute); later starts are quicker.
- Everything is clickable: storefront, cart, checkout, Seller Center, Super Admin, Settings Center.
- Demo accounts, password **Demo@12345** (not a secret; fake accounts on this computer only, buttons on the login page):
  - Super Admin `03000000090` (the two-step code is filled in automatically in the demo)
  - Seller (Demo Kiryana Store) `03000000011`
  - Customers `03000000001`, `03000000002`
- Menu: **Reset demo data…** starts again with fresh data; **Leave demo** goes back to the server address.

## Safety
- The demo Super Admin and the auto-filled two-step code exist only in the offline demo build (`APP_ENV=development`,
  `NEXT_PUBLIC_DEMO=1`); `seed-demo` refuses the offline admin outside development, and the staging/production website does not contain the demo strip or buttons.
- Demo keys are made on first start and kept beside the demo database on that computer.
