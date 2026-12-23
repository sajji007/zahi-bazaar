# Master Requirements Audit

_Made by `scripts/audit-matrix.py` from `docs/audit/requirements.txt`. Change the list, then run the script._

Date: 2026-12-22, branch `pilot-v1`. The live site still runs the older `main`.

**What was compared.** Every bullet of phases 3 to 13 of the owner's "Full Enterprise Source Code Audit" prompt. The older sources it names
(the 58-section master prompt, and the logo, app icon, Official Store and Super Admin instructions) are **not in this repository**; they were
written in another tool. They could not be checked line by line. If the owner sends them, their points are added to the list.

**How to read the evidence.** `x.test` is a file in `apps/api/test/`, run against a real Postgres. `desk-flow.py` and `pilot-flow.py` in `scripts/e2e/`
use the website in a real browser. A file name alone means the code was read and tried, not that an automatic test covers it.
COMPLETE means it works on this branch in those checks; it does not mean it was seen on the live site or on a real phone.

| Status | Count |
|---|---|
| COMPLETE | 306 |
| PARTIALLY COMPLETE | 36 |
| UI ONLY | 0 |
| NOT IMPLEMENTED | 3 |
| BROKEN | 0 |
| BLOCKED | 2 |
| NOT APPLICABLE | 1 |
| **Total** | **348** |

## Phase 3: Customer platform

| Ref | Requirement | Status | Evidence / what is missing |
|---|---|---|---|
| 3.1.1 | Customer registration and login | COMPLETE | access.test, hardening.test (refresh, wrong codes); pilot-flow.py; password only, phone code by SMS is a separate blocked item |
| 3.1.2 | Customer profiles | COMPLETE | /account name change and address book; PATCH in customer.ts; pilot.test (account deletion) |
| 3.1.3 | Multiple delivery addresses | COMPLETE | seller-manage.test 'a signed-in customer can type a new address'; /account |
| 3.1.4 | City and area selection | COMPLETE | cities.test; pilot.test 'home delivery to a covered area' |
| 3.1.5 | Product browsing | COMPLETE | pilot-flow.py; desk-flow.py |
| 3.1.6 | Product search | COMPLETE | pilot.test 'finds items despite small mistakes and Roman Urdu words' |
| 3.1.7 | Product categories | COMPLETE | cities.test 'a category switched off in a city'; desk-flow.py |
| 3.1.8 | Filters and sorting | COMPLETE | promotions.test 'list, product page and checkout'; price, category, sale and delivery filters on /search |
| 3.1.9 | Product variants | COMPLETE | orders.test; ProductOptions screen (SellerMore.tsx) |
| 3.1.10 | Product stock availability | COMPLETE | orders.test 'refuses to sell more than the available stock' |
| 3.1.11 | Wishlist | COMPLETE | control.test 'wishlist off → 403'; /wishlist walked by desk-flow.py |
| 3.1.12 | Shopping cart | COMPLETE | pilot-flow.py (cart to order) |
| 3.1.13 | Checkout | COMPLETE | orders.test; pilot-flow.py |
| 3.1.14 | Order history | COMPLETE | /orders; orders.test |
| 3.1.15 | Order tracking | COMPLETE | pilot.test 'needs the right order number and the right mobile number together' |
| 3.1.16 | Customer notifications | PARTIALLY COMPLETE | In-app list, unread count and browser push work (chat-push.test); the Android app on a closed phone needs Firebase |
| 3.1.17 | Reviews and ratings | COMPLETE | seller-manage.test 'a customer uploads a review photo'; seller answers and staff hiding in the screens |
| 3.1.18 | Customer support | COMPLETE | desk-flow.py (question sent, staff answer read by the customer) |
| 3.1.19 | Returns and refunds | PARTIALLY COMPLETE | Return with photos, answer, refund and stock work (orders.test, official.test, desk-flow.py); replacement instead of money is not built; the app cannot attach photos |
| 3.1.20 | Responsive mobile and desktop interfaces | COMPLETE | desk-flow.py opens 28 admin pages at 390 px and 1366 px and fails on sideways scroll; pilot-flow.py at phone size |

## Phase 3: Product management

| Ref | Requirement | Status | Evidence / what is missing |
|---|---|---|---|
| 3.2.1 | Product creation and editing | COMPLETE | seller-manage.test; orders.test 'a product is only public after…' |
| 3.2.2 | Product images | COMPLETE | media.test; seller-manage.test 'removes a photo' |
| 3.2.3 | Product variants | COMPLETE | orders.test; 'Size aur rang' in the seller screen |
| 3.2.4 | SKU and barcode | COMPLETE | seller-manage.test 'SKU and barcode are kept, and another shop cannot change them'; seller screen 'SKU aur barcode' |
| 3.2.5 | Product pricing | COMPLETE | seller-manage.test; promotions.test |
| 3.2.6 | Discount management | COMPLETE | sale price, coupons (seller-manage.test) and flash sale (promotions.test) |
| 3.2.7 | Inventory tracking | COMPLETE | orders.test (reservations, race); official.test (warehouses) |
| 3.2.8 | Product approval | COMPLETE | orders.test 'a product is only public after store approval and product moderation' |
| 3.2.9 | Product visibility | COMPLETE | seller-manage.test 'hides and shows it again' |
| 3.2.10 | Product scheduling | COMPLETE | hardening.test '…goes live at once, and on its chosen day' |
| 3.2.11 | Product bulk import/export | COMPLETE | courier.test 'a product file is taken in whole or not at all'; CSV only, not .xlsx |
| 3.2.12 | Low-stock notifications | COMPLETE | hardening.test 'a low-stock message goes out once' |
| 3.2.13 | Product deletion and archival | COMPLETE | seller-manage.test 'a product in an open order cannot be deleted' |

## Phase 3: Seller management

| Ref | Requirement | Status | Evidence / what is missing |
|---|---|---|---|
| 3.3.1 | Seller registration | COMPLETE | orders.test helpers (every shop is registered through the API); shop-server.test |
| 3.3.2 | Seller verification | COMPLETE | cities.test 'approval names the documents still to accept' |
| 3.3.3 | Seller approval and rejection | COMPLETE | cities.test; access.test |
| 3.3.4 | Seller profiles | COMPLETE | seller-manage.test 'the owner changes mobile and address' |
| 3.3.5 | Seller storefront | COMPLETE | /store/[slug]; seller-manage.test 'the shop page shows the details' |
| 3.3.6 | Seller product management | COMPLETE | seller-manage.test |
| 3.3.7 | Seller inventory | COMPLETE | seller-manage.test 'changes stock both ways' |
| 3.3.8 | Seller order management | COMPLETE | orders.test 'moves through the state machine' |
| 3.3.9 | Seller sales reports | COMPLETE | seller-manage.test 'weekly reports for a shop and for the owner' |
| 3.3.10 | Seller commission reports | COMPLETE | SellerMoney statement; orders.test 'commission payment…' |
| 3.3.11 | Seller settlements | COMPLETE | hardening.test 'prepares a weekly payout by itself'; orders.test |
| 3.3.12 | Seller account status | COMPLETE | orders.test 'restricting a seller…'; hardening.test commission limit |
| 3.3.13 | Seller permissions | COMPLETE | access.test 'every shop address refuses…'; four shop roles |
| 3.3.14 | Seller suspension and restoration | COMPLETE | orders.test 'restricting a seller blocks new orders but keeps existing ones'; appeals |

## Phase 3: Order management

| Ref | Requirement | Status | Evidence / what is missing |
|---|---|---|---|
| 3.4.1 | Order creation | COMPLETE | orders.test 'places an order once' |
| 3.4.2 | Stock reservation | COMPLETE | orders.test; hardening.test (expiry) |
| 3.4.3 | Order confirmation | COMPLETE | orders.test; pilot-flow.py |
| 3.4.4 | Seller-specific order splitting | COMPLETE | seed-demo places orders over several shops; official.test |
| 3.4.5 | Multiple seller shipments | COMPLETE | one shipment per shop, unit.test 'allows only valid transitions per delivery method' |
| 3.4.6 | Order status management | COMPLETE | orders.test 'refuses an invalid jump' |
| 3.4.7 | Cancellation | COMPLETE | orders.test 'customer cancellation…'; hardening.test part-cancel |
| 3.4.8 | Returns | COMPLETE | orders.test 'return and refund'; desk-flow.py |
| 3.4.9 | Refunds | COMPLETE | orders.test; official.test; promotions.test (cancelled paid order goes to the give-back list) |
| 3.4.10 | Delivery confirmation | COMPLETE | orders.test 'needs the customer confirmation code' |
| 3.4.11 | COD management | COMPLETE | orders.test 'rider delivers with the code, cash is tracked and handed over' |
| 3.4.12 | Order history | COMPLETE | order_events shown to customer, shop and staff |
| 3.4.13 | Order audit trail | COMPLETE | orders.test 'a staff status override needs a reason and is audited' |

## Phase 4: Official Store

| Ref | Requirement | Status | Evidence / what is missing |
|---|---|---|---|
| 4.1.1 | Default name: Zahi Bazaar Official | COMPLETE | control.test 'keeps the default name' |
| 4.1.2 | Official verification badge | COMPLETE | store page and product cards; official_store document |
| 4.1.3 | Dedicated storefront | COMPLETE | /store/zahi-bazaar-official; desk-flow.py |
| 4.1.4 | Separate product catalog | COMPLETE | promotions.test 'the owner runs the Official Store from the seller screens' |
| 4.1.5 | Dedicated banners | COMPLETE | control.test (draft, preview, publish of the store document) |
| 4.1.6 | Own inventory | COMPLETE | official.test |
| 4.1.7 | Own suppliers | COMPLETE | official.test 'pays the supplier' |
| 4.1.8 | Purchase orders | COMPLETE | official.test 'receives in parts, never more than ordered' |
| 4.1.9 | Purchase costs | COMPLETE | official.test 'uses the average cost after a dearer purchase' |
| 4.1.10 | Selling prices | COMPLETE | promotions.test; seller screens |
| 4.1.11 | Product profit calculations | COMPLETE | official.test 'a sale brings income and its cost' |
| 4.1.12 | Stock transfers | COMPLETE | official.test 'moves between warehouses' |
| 4.1.13 | Warehouse management | COMPLETE | official.test 'a warehouse with stock, and the main one, cannot be closed' |
| 4.1.14 | Stock adjustments | COMPLETE | official.test 'follows counted corrections' |
| 4.1.15 | Damaged stock | COMPLETE | official.test 'writes off damage at cost' |
| 4.1.16 | Purchase returns | COMPLETE | official.test 'a purchase return lowers the bill' |
| 4.1.17 | Customer returns | COMPLETE | official.test 'a returned item goes back to stock at its cost' |
| 4.1.18 | Refund management | COMPLETE | official.test; desk-flow.py |
| 4.1.19 | Own-store promotions | COMPLETE | flash sale, coupons and sale price through the seller screens (promotions.test) |
| 4.1.20 | Official Store sales reports | COMPLETE | /admin/official-store/business and the shop report |

## Phase 4: Financial separation

| Ref | Requirement | Status | Evidence / what is missing |
|---|---|---|---|
| 4.2.1 | Marketplace commission revenue | COMPLETE | orders.test (ledger); platform account of its own |
| 4.2.2 | Official Store sales | COMPLETE | official.test, official:sales account |
| 4.2.3 | Official Store cost of goods sold | COMPLETE | official.test |
| 4.2.4 | Official Store gross profit | COMPLETE | official.test (officialProfit) |
| 4.2.5 | Official Store operating expenses | COMPLETE | official.test 'expenses lower the profit and can be taken back, never deleted' |
| 4.2.6 | Official Store net profit | COMPLETE | official.test |
| 4.2.7 | Supplier payments | COMPLETE | official.test 'not more than is owed and not twice' |
| 4.2.8 | Delivery expenses | COMPLETE | expense kind in the Official Store screen; courier cost on shipments |
| 4.2.9 | Refunds | COMPLETE | official.test 'the refund is an expense' |

## Phase 5: Universal record controls

| Ref | Requirement | Status | Evidence / what is missing |
|---|---|---|---|
| 5.1.1 | Add | COMPLETE | desk-flow.py; control.test |
| 5.1.2 | View | COMPLETE | desk-flow.py (28 pages) |
| 5.1.3 | Edit | COMPLETE | control.test; desk-flow.py |
| 5.1.4 | Update | COMPLETE | unit.test 'a field that was not sent stays untouched' |
| 5.1.5 | Duplicate | PARTIALLY COMPLETE | products only (promotions.test 'a copied product is a draft without stock') |
| 5.1.6 | Delete | COMPLETE | control.test 'soft-deletes a category' |
| 5.1.7 | Archive | COMPLETE | products (seller-manage.test); couriers and fees are ended, not deleted |
| 5.1.8 | Restore | COMPLETE | control.test '…and restores it' |
| 5.1.9 | Enable | COMPLETE | features, cities, banners, coupons, categories |
| 5.1.10 | Disable | COMPLETE | control.test 'warns before disabling a feature others depend on' |
| 5.1.11 | Show | COMPLETE | banners, homepage parts, products |
| 5.1.12 | Hide | COMPLETE | seller-manage.test 'hides and shows it again' |
| 5.1.13 | Publish | COMPLETE | control.test 'saves a draft without changing the live store…' |
| 5.1.14 | Unpublish | COMPLETE | config restore-default, pages and products can be hidden again |
| 5.1.15 | Reorder | PARTIALLY COMPLETE | homepage parts, menus, categories, banners; not cities or custom pages |
| 5.1.16 | Search | COMPLETE | orders, sellers, catalogue, people, settings |
| 5.1.17 | Filter | COMPLETE | orders by status and city, products by state, audit log |
| 5.1.18 | Bulk Actions | PARTIALLY COMPLETE | banners and the product file only; no tick-many on orders, sellers or products |
| 5.1.19 | Import | PARTIALLY COMPLETE | products (CSV) only |
| 5.1.20 | Export | COMPLETE | orders, products, sellers, ledger and report as CSV |
| 5.1.21 | Reset to Default | COMPLETE | control.test 'restores the default branding'; settings |

## Phase 5: Settings Center

| Ref | Requirement | Status | Evidence / what is missing |
|---|---|---|---|
| 5.2.1 | General settings | COMPLETE | control.test 'lists settings with explanations and sections' |
| 5.2.2 | Branding | COMPLETE | config document, colours used by the website Shell |
| 5.2.3 | Website | COMPLETE | desk-flow.py publishes an announcement and a new visitor sees it |
| 5.2.4 | Android app settings | PARTIALLY COMPLETE | smallest allowed version and app switches work; name and icon need a new build |
| 5.2.5 | Marketplace | COMPLETE | hardening.test (minimum order, COD limit) |
| 5.2.6 | Official Store | COMPLETE | control.test |
| 5.2.7 | Sellers | COMPLETE | hardening.test (document and commission limit) |
| 5.2.8 | Products | COMPLETE | hardening.test 'without product review a listing… goes live' |
| 5.2.9 | Categories | COMPLETE | /admin/categories; control.test |
| 5.2.10 | Cities | COMPLETE | cities.test |
| 5.2.11 | Areas | COMPLETE | cities.test 'adds an area and switches it off' |
| 5.2.12 | Delivery | COMPLETE | hardening.test; seller-manage.test |
| 5.2.13 | Couriers | COMPLETE | courier.test; /admin/couriers walked by desk-flow.py |
| 5.2.14 | Payments | PARTIALLY COMPLETE | cash and checked bank transfer; online payment blocked |
| 5.2.15 | Commissions | COMPLETE | seller-manage.test commission rules |
| 5.2.16 | Taxes | COMPLETE | hardening.test 'tax is added only when prices do not already include it' |
| 5.2.17 | Financial rules | COMPLETE | settlement day, limits (hardening.test) |
| 5.2.18 | Marketing | PARTIALLY COMPLETE | coupons, flash sale, featured shops; referral, loyalty and sponsored products not built |
| 5.2.19 | Notifications | PARTIALLY COMPLETE | in-app and browser push; SMS and e-mail not connected |
| 5.2.20 | Customers | COMPLETE | orders only with an account (chat-push.test), limits (hardening.test) |
| 5.2.21 | Security | COMPLETE | hardening.test; lockout and session settings |
| 5.2.22 | Backup | COMPLETE | scripts/backup.sh reads the retention setting |
| 5.2.23 | Integrations | BLOCKED | every outside service needs an account; switches refuse to turn on (hardening.test SMS) |
| 5.2.24 | Feature management | COMPLETE | control.test; promotions.test |

## Phase 5: Homepage and website content

| Ref | Requirement | Status | Evidence / what is missing |
|---|---|---|---|
| 5.3.1 | Header | COMPLETE | menu and logo text from the website document (Shell.tsx) |
| 5.3.2 | Footer | COMPLETE | footer document, plain form |
| 5.3.3 | Navigation | COMPLETE | menu document, plain form |
| 5.3.4 | Homepage banners | COMPLETE | /admin/banners with order and dates |
| 5.3.5 | Product sections | COMPLETE | homepage document |
| 5.3.6 | Category sections | COMPLETE | homepage document |
| 5.3.7 | Featured sellers | COMPLETE | promotions.test 'a featured shop shows on the homepage until it is taken off' |
| 5.3.8 | Official Store sections | COMPLETE | homepage document |
| 5.3.9 | Flash sales | COMPLETE | promotions.test |
| 5.3.10 | Promotional sections | PARTIALLY COMPLETE | banners and text blocks on own pages; no free promotional block type on the homepage |
| 5.3.11 | Announcement bars | COMPLETE | desk-flow.py: written, published, seen by a new visitor |
| 5.3.12 | Homepage content | COMPLETE | headings in both languages per part |
| 5.3.13 | Section visibility | COMPLETE | homepage form 'Dikhe' |
| 5.3.14 | Section order | COMPLETE | homepage form arrows |
| 5.3.15 | Supported layouts | PARTIALLY COMPLETE | the 'layout' value can be saved but the website shows one layout per part |
| 5.3.16 | Mobile and desktop presentation | COMPLETE | 'Kahan dikhe' per part; control.test display switches |
| 5.3.17 | Draft, Preview, Publish and Restore | COMPLETE | control.test; desk-flow.py |

## Phase 5: Feature switches enforced by the server

| Ref | Requirement | Status | Evidence / what is missing |
|---|---|---|---|
| 5.4.1 | Local Shopping | COMPLETE | shipping.ts gate; control.test city override |
| 5.4.2 | Nationwide Shopping | COMPLETE | shipping.ts gate |
| 5.4.3 | Seller Self Delivery | COMPLETE | shipping.ts gate; pilot.test |
| 5.4.4 | Platform Rider Delivery | COMPLETE | shipping.ts gate; orders.test |
| 5.4.5 | Courier Delivery | COMPLETE | shipping.ts gate; promotions.test local-only |
| 5.4.6 | Store Pickup | COMPLETE | pilot.test 'starts off, hides pickup everywhere, and the owner can turn it on and off again' |
| 5.4.7 | COD | COMPLETE | hardening.test COD limit; shipping.ts |
| 5.4.8 | Online Payments | BLOCKED | needs a payment company account; switch refuses to turn on |
| 5.4.9 | Coupons | COMPLETE | seller-manage.test |
| 5.4.10 | Flash Sales | COMPLETE | promotions.test |
| 5.4.11 | Referral Program | NOT IMPLEMENTED | switch refuses to turn on (promotions.test); rewards need the owner's rules |
| 5.4.12 | Loyalty Program | NOT IMPLEMENTED | switch refuses to turn on; point values need the owner's rules |
| 5.4.13 | Wishlist | COMPLETE | control.test 'wishlist off → 403' |
| 5.4.14 | Product Reviews | COMPLETE | customer.ts gate |
| 5.4.15 | Featured Stores | COMPLETE | promotions.test |
| 5.4.16 | Sponsored Products | NOT IMPLEMENTED | switch refuses to turn on; prices need the owner's decision |
| 5.4.17 | Customer Support | COMPLETE | customer.ts gate; desk-flow.py |
| 5.4.18 | Seller Registration | COMPLETE | control.test maintenance and per city switch |
| 5.4.19 | Maintenance Mode | COMPLETE | control.test 'maintenance mode stops new orders and sign-ups but not reading' |
| 5.4.20 | Global, city and seller-level configuration | PARTIALLY COMPLETE | global and city in every place; shop- and category-level at checkout and in admin, not in every list |
| 5.4.21 | Switching off never harms existing orders or money | COMPLETE | orders.test 'keeps existing ones'; switches only gate new actions |

## Phase 6: Deletion system

| Ref | Requirement | Status | Evidence / what is missing |
|---|---|---|---|
| 6.1.1 | Soft Delete | COMPLETE | control.test |
| 6.1.2 | Archive | COMPLETE | seller-manage.test |
| 6.1.3 | Trash Bin | COMPLETE | /admin/trash; control.test |
| 6.1.4 | Restore | COMPLETE | control.test |
| 6.1.5 | Dependency Checking | COMPLETE | control.test; services/trash.ts |
| 6.1.6 | Deletion Confirmation | COMPLETE | typed confirmation and password |
| 6.1.7 | Retention Period | COMPLETE | control.test 'refuses permanent deletion before the retention period' |
| 6.1.8 | Restricted Permanent Delete | COMPLETE | trash.purge permission plus password |
| 6.1.9 | Shows affected records before deletion | COMPLETE | trash check endpoint, shown in the screen |
| 6.1.10 | Protects finance, settlements, audit logs | COMPLETE | control.test 'never deletes protected records'; append-only triggers |
| 6.1.11 | Rollback, correction entries, archival | COMPLETE | config rollback, ledger reversals (orders.test, official.test) |

## Phase 6: Permissions

| Ref | Requirement | Status | Evidence / what is missing |
|---|---|---|---|
| 6.2.1 | Custom roles | COMPLETE | control.test 'a custom role only gets the permissions it was given' |
| 6.2.2 | View | COMPLETE | separate *.view permissions |
| 6.2.3 | Create | PARTIALLY COMPLETE | create and edit share one 'manage' permission in most areas |
| 6.2.4 | Edit | COMPLETE | *.manage permissions |
| 6.2.5 | Delete | COMPLETE | trash permissions |
| 6.2.6 | Restore | COMPLETE | trash.restore |
| 6.2.7 | Approve | COMPLETE | sellers.verify, products.moderate, finance approvals |
| 6.2.8 | Publish | COMPLETE | website.manage with recent password |
| 6.2.9 | Export | COMPLETE | separate export permission checked by the server |
| 6.2.10 | Financial Access | COMPLETE | finance.*; access.test |
| 6.2.11 | Settings Management | COMPLETE | settings.manage |
| 6.2.12 | Security Management | COMPLETE | roles.manage, security settings with password |
| 6.2.13 | Enforced on the backend | COMPLETE | access.test tries every admin and shop address |
| 6.2.14 | MFA or re-authentication for sensitive operations | COMPLETE | control.test 'sensitive actions need a recent password confirmation' |

## Phase 7: Cities

| Ref | Requirement | Status | Evidence / what is missing |
|---|---|---|---|
| 7.1.1 | Khairpur Tamewali: first launch city | COMPLETE | seed; cities.test |
| 7.1.2 | Bahawalpur: coming soon | COMPLETE | seed; control.test |
| 7.1.3 | Hasilpur: coming soon | COMPLETE | seed; control.test |
| 7.1.4 | Add, edit, activate, pause and deactivate cities | COMPLETE | cities.test; shop-server.test |
| 7.1.5 | District | COMPLETE | districts linked to every city |
| 7.1.6 | Province | COMPLETE | cities.test 'lists cities of every province' |
| 7.1.7 | Areas | COMPLETE | cities.test |
| 7.1.8 | Neighborhoods | COMPLETE | area kind 'mohalla' |
| 7.1.9 | Villages | COMPLETE | area kind 'village' |
| 7.1.10 | Delivery zones | COMPLETE | /admin/couriers zones; pilot.test coverage |
| 7.1.11 | Sellers | COMPLETE | sellers.city_id; orders.test |
| 7.1.12 | Products | COMPLETE | cities.test city category switch |
| 7.1.13 | City managers | COMPLETE | control.test; orders.test |
| 7.1.14 | Delivery settings | COMPLETE | city overrides in the Settings Center (control.test) |
| 7.1.15 | Promotions | COMPLETE | city coupons and banners |
| 7.1.16 | Reports | COMPLETE | /admin/reports by city; seller-manage.test (a city manager gets the own city only) |
| 7.1.17 | Support contacts | COMPLETE | general.support_phone and support_whatsapp can differ per city |
| 7.1.18 | Manual city selection | COMPLETE | pilot-flow.py |
| 7.1.19 | Optional GPS-assisted detection | PARTIALLY COMPLETE | 'nearest town' button uses the browser location; built, not tried with a real phone's GPS; not in the app |
| 7.1.20 | Number of cities not hardcoded | COMPLETE | cities.test |
| 7.1.21 | New cities without a new release | COMPLETE | cities.test 'new ones hidden from customers until switched on' |
| 7.1.22 | City data and permissions isolated | COMPLETE | orders.test; control.test; access.test |

## Phase 8: Delivery models

| Ref | Requirement | Status | Evidence / what is missing |
|---|---|---|---|
| 8.1.1 | 1. Seller Self Delivery | COMPLETE | orders.test; pilot.test |
| 8.1.2 | 2. Optional Zahi Rider Delivery | COMPLETE | orders.test 'rider delivers with the code' |
| 8.1.3 | 3. Third-party Courier Delivery | PARTIALLY COMPLETE | booking by hand works; no courier company is connected |
| 8.1.4 | 4. Store Pickup | COMPLETE | pilot.test; off by default as the owner asked |

## Phase 8: Seller self delivery

| Ref | Requirement | Status | Evidence / what is missing |
|---|---|---|---|
| 8.2.1 | Seller delivery zones | COMPLETE | seller-manage.test 'shows delivery settings and areas' |
| 8.2.2 | Delivery fees | COMPLETE | pilot.test; seller-manage.test |
| 8.2.3 | Free delivery thresholds | COMPLETE | seller-manage.test; hardening.test |
| 8.2.4 | Minimum order values | COMPLETE | hardening.test 'smallest order' |
| 8.2.5 | Delivery time estimates | COMPLETE | estimated minutes shown on the product page and cart |
| 8.2.6 | Seller delivery staff | COMPLETE | seller-manage.test 'the shop names who delivers'; Team screen and order list |
| 8.2.7 | Delivery status updates | COMPLETE | orders.test |
| 8.2.8 | Delivery confirmation | COMPLETE | orders.test |
| 8.2.9 | OTP verification where applicable | COMPLETE | each order's own code, no SMS needed (orders.test) |
| 8.2.10 | COD collection records | COMPLETE | orders.test 'seller collected COD and owes commission' |

## Phase 8: Courier management

| Ref | Requirement | Status | Evidence / what is missing |
|---|---|---|---|
| 8.3.1 | Manual courier booking | COMPLETE | courier.test 'booked by hand, tracked, delivered…' |
| 8.3.2 | Courier tracking number | COMPLETE | courier.test: the customer sees it on the order |
| 8.3.3 | Courier status | PARTIALLY COMPLETE | staff move the order's status by hand; no separate list of courier steps |
| 8.3.4 | Shipping charges | COMPLETE | courier.test; rates by weight |
| 8.3.5 | COD amount | COMPLETE | hardening.test part-cancel lowers it |
| 8.3.6 | Delivery confirmation | COMPLETE | courier.test: staff confirm from tracking, the shop cannot |
| 8.3.7 | Return shipment | PARTIALLY COMPLETE | the order can be marked returned; no tracking number for the way back |
| 8.3.8 | Courier reconciliation | PARTIALLY COMPLETE | courier.test: cash owed goes back to zero when paid; by company, not parcel by parcel |
| 8.3.9 | Interface for a later courier API | PARTIALLY COMPLETE | provider table and switch exist; no adapter written because no company is chosen |
| 8.3.10 | Food and 19-litre water stay local | COMPLETE | promotions.test 'a local-only category is never offered by courier' |

## Phase 9: Commission and finance

| Ref | Requirement | Status | Evidence / what is missing |
|---|---|---|---|
| 9.1.1 | Percentage commission | COMPLETE | unit.test; seller-manage.test |
| 9.1.2 | Fixed commission | COMPLETE | unit.test 'never exceeds the value it is charged on' |
| 9.1.3 | Category-specific commission | COMPLETE | seller-manage.test 'own category beats its parent' |
| 9.1.4 | Seller-specific commission | COMPLETE | seller-manage.test |
| 9.1.5 | City-specific commission | COMPLETE | courier.test 'a city can have its own commission' |
| 9.1.6 | Subscription fees | COMPLETE | courier.test 'a shop fee is charged once'; charged by the owner's click, not by itself each month |
| 9.1.7 | Featured product charges | PARTIALLY COMPLETE | can be charged by hand as a fee; not tied to a sponsored product |
| 9.1.8 | Advertising revenue | PARTIALLY COMPLETE | can be charged by hand as a fee; there is no advertising product |
| 9.1.9 | Delivery revenue | COMPLETE | orders.test; ledger account |
| 9.1.10 | Seller settlement | COMPLETE | orders.test; hardening.test |
| 9.1.11 | COD reconciliation | PARTIALLY COMPLETE | riders exact (orders.test); couriers by amount only |
| 9.1.12 | Refund adjustments | COMPLETE | orders.test 'commission is reversed' |
| 9.1.13 | Seller payable balance | COMPLETE | orders.test 'seller payable is settled' |
| 9.1.14 | Seller receivable balance | COMPLETE | orders.test; hardening.test limit |
| 9.1.15 | One ledger, history cannot be changed | COMPLETE | orders.test 'balanced ledger'; database triggers |
| 9.1.16 | Totals reconcile | COMPLETE | orders.test; restore test checks the balance |
| 9.1.17 | Test cases for calculations | COMPLETE | unit.test, orders.test, official.test |
| 9.1.18 | No invented rates | PARTIALLY COMPLETE | a 5% default commission was already in the first database file; the owner has to confirm it. Tax, fees and courier rates start empty |

## Phase 10: Branding

| Ref | Requirement | Status | Evidence / what is missing |
|---|---|---|---|
| 10.1.1 | Original ZB design kept | COMPLETE | brand/generated made from the owner's logo |
| 10.1.2 | Blue and orange | COMPLETE | website and app theme |
| 10.1.3 | White ZB lettering | COMPLETE | logo file unchanged |
| 10.1.4 | Zahi Bazaar name | COMPLETE | header, app label |
| 10.1.5 | Shop Local. Shop Pakistan. | COMPLETE | header, footer, listing |

## Phase 10: Android

| Ref | Requirement | Status | Evidence / what is missing |
|---|---|---|---|
| 10.2.1 | Application icon | COMPLETE | APK inspected on CI |
| 10.2.2 | Adaptive icons | COMPLETE | APK inspected on CI |
| 10.2.3 | Splash screen | COMPLETE | in the APK; seen on the CI emulator |
| 10.2.4 | Navigation | COMPLETE | emulator test on CI 'All tests passed' |
| 10.2.5 | Notifications | PARTIALLY COMPLETE | in-app messages and browser push; push of the Android app needs Firebase |
| 10.2.6 | Responsive layouts | COMPLETE | Flutter tests and emulator; not tried on a real phone |
| 10.2.7 | App permissions | COMPLETE | only INTERNET |
| 10.2.8 | Deep links where implemented | NOT APPLICABLE | none promised; links open the website |
| 10.2.9 | Build configuration | PARTIALLY COMPLETE | APK and AAB build on CI; the owner's upload key is missing, so the AAB is not for Play |

## Phase 10: Website

| Ref | Requirement | Status | Evidence / what is missing |
|---|---|---|---|
| 10.3.1 | Responsive layout | COMPLETE | desk-flow.py; pilot-flow.py |
| 10.3.2 | SEO | COMPLETE | JSON-LD, sitemap, titles |
| 10.3.3 | Page metadata | COMPLETE | product, shop, city pages |
| 10.3.4 | Product URLs | COMPLETE | /p/[slug] |
| 10.3.5 | City landing pages | COMPLETE | /city/[slug] |
| 10.3.6 | Search engine indexing controls | COMPLETE | robots.ts; private pages left out |
| 10.3.7 | Social sharing previews | COMPLETE | Open Graph tags with the product picture |
| 10.3.8 | Performance | PARTIALLY COMPLETE | server answers measured; no Lighthouse or live-site measurement |
| 10.3.9 | Accessibility | PARTIALLY COMPLETE | labels, focus rings, reduced motion; no formal check with a screen reader |
| 10.3.10 | English and Urdu | PARTIALLY COMPLETE | customer pages and app in both; shop and admin screens are Roman Urdu and English |

## Phase 11: Database

| Ref | Requirement | Status | Evidence / what is missing |
|---|---|---|---|
| 11.1.1 | Database schema | COMPLETE | 109 tables; DATABASE_SCHEMA.md |
| 11.1.2 | Relationships | COMPLETE | 201 foreign keys |
| 11.1.3 | Foreign keys | COMPLETE | counted from the live schema |
| 11.1.4 | Indexes | COMPLETE | 238, 25 added in 0016 for busy links |
| 11.1.5 | Constraints | COMPLETE | 189 checks, 44 unique constraints |
| 11.1.6 | Transactions | COMPLETE | orders.test concurrency |
| 11.1.7 | Migration safety | COMPLETE | checksums, each file once; upgrade of main's data checked |
| 11.1.8 | Data isolation | COMPLETE | row security on all 109 tables; access.test |
| 11.1.9 | Duplicate prevention | COMPLETE | orders.test idempotency; official.test 'the same press twice counts once' |
| 11.1.10 | Data integrity | COMPLETE | append-only triggers; balance check |
| 11.1.11 | Query performance | COMPLETE | PERFORMANCE_AUDIT_REPORT.md |

## Phase 11: Backup

| Ref | Requirement | Status | Evidence / what is missing |
|---|---|---|---|
| 11.2.1 | Automated database backups | PARTIALLY COMPLETE | daily through the Windows app, only while it is open; script needs a computer to run on |
| 11.2.2 | Encrypted backups | COMPLETE | backup.sh AES-256; wrong key refused |
| 11.2.3 | Separate backup storage | PARTIALLY COMPLETE | second copy tested on one machine; a real second place needs the owner |
| 11.2.4 | Configurable retention | COMPLETE | read from the Settings Center |
| 11.2.5 | Media backup strategy | COMPLETE | backup.test 'copies every table and every picture' |
| 11.2.6 | Backup status dashboard | COMPLETE | /admin/backups |
| 11.2.7 | Manual backup | COMPLETE | script and Windows app |
| 11.2.8 | Restore functionality | COMPLETE | restore test passed 2026-12-22 |
| 11.2.9 | Backup verification | COMPLETE | damaged copy and wrong key refused |
| 11.2.10 | Recovery documentation | COMPLETE | BACKUP_RECOVERY.md |
| 11.2.11 | Practical 3-2-1 strategy | PARTIALLY COMPLETE | written and scripted; third copy needs a place chosen by the owner |
| 11.2.12 | Restoration tested in a safe environment | COMPLETE | BACKUP_AND_RECOVERY_REPORT.md |

## Phase 12: Security

| Ref | Requirement | Status | Evidence / what is missing |
|---|---|---|---|
| 12.1.1 | Authentication | COMPLETE | hardening.test; access.test |
| 12.1.2 | Password hashing | COMPLETE | unit.test |
| 12.1.3 | MFA | COMPLETE | hardening.test 'an authenticator code works only once' |
| 12.1.4 | Session handling | COMPLETE | hardening.test 'an old refresh token ends the session for good' |
| 12.1.5 | Role-based access | COMPLETE | control.test; access.test |
| 12.1.6 | API authorization | COMPLETE | access.test over every address |
| 12.1.7 | Tenant and city isolation | COMPLETE | access.test; orders.test |
| 12.1.8 | SQL injection | COMPLETE | every query uses parameters (postgres.js); reviewed |
| 12.1.9 | XSS | COMPLETE | React escaping, JSON-LD escaped, security headers; reviewed |
| 12.1.10 | CSRF | COMPLETE | no login cookies: a token is sent in a header |
| 12.1.11 | Rate limiting | COMPLETE | hardening.test 'counted in the database' |
| 12.1.12 | Brute-force protection | COMPLETE | hardening.test 'counts wrong password-reset codes' |
| 12.1.13 | File upload security | COMPLETE | media.test 'detects file type from content' |
| 12.1.14 | Secure media access | COMPLETE | media.test 'seller documents stay private' |
| 12.1.15 | Secret management | COMPLETE | control.test 'never stores secrets' |
| 12.1.16 | HTTPS | COMPLETE | HSTS; release app refuses plain http |
| 12.1.17 | CORS | COMPLETE | allow-list |
| 12.1.18 | Audit logging | COMPLETE | control.test |
| 12.1.19 | Financial access | COMPLETE | control.test; official.test; access.test |
| 12.1.20 | Backup encryption | COMPLETE | restore test with the wrong key |
| 12.1.21 | Dependency vulnerabilities | COMPLETE | pnpm audit 2026-12-22: none known |
| 12.1.22 | Sellers cannot see other sellers' data | COMPLETE | access.test 'the owner of another shop' |
| 12.1.23 | City managers cannot reach other cities | COMPLETE | orders.test; seller-manage.test report |
| 12.1.24 | Ordinary staff cannot use Super Admin operations | COMPLETE | control.test; access.test |

## Phase 13: Performance and infrastructure

| Ref | Requirement | Status | Evidence / what is missing |
|---|---|---|---|
| 13.1.1 | Backend performance | COMPLETE | PERFORMANCE_AUDIT_REPORT.md |
| 13.1.2 | Database performance | COMPLETE | measured with 20,000 products |
| 13.1.3 | API response times | COMPLETE | measured |
| 13.1.4 | Image optimization | PARTIALLY COMPLETE | shrunk before upload; one size for all screens |
| 13.1.5 | Image delivery | COMPLETE | cached for a year by content name |
| 13.1.6 | Caching | COMPLETE | edge cache for photos, short cache for lists |
| 13.1.7 | CDN configuration | PARTIALLY COMPLETE | Cloudflare in use on the live site; not measured from here |
| 13.1.8 | Search performance | COMPLETE | 29-34 ms, price sorting 269 ms at 20,000 products |
| 13.1.9 | Mobile loading speed | PARTIALLY COMPLETE | not measured on a phone network |
| 13.1.10 | Large product catalogs | COMPLETE | 20,000 products on a scratch database |
| 13.1.11 | Concurrent checkout | COMPLETE | orders.test last unit; 20 readers at once |
| 13.1.12 | Concurrent stock updates | COMPLETE | orders.test 'exactly one order succeeds' |
| 13.1.13 | Error handling | COMPLETE | one error shape with a request number; unit.test plain words |
| 13.1.14 | Monitoring | PARTIALLY COMPLETE | health page and logs; nobody is alerted from outside |
| 13.1.15 | Logging | COMPLETE | structured lines with request number |
| 13.1.16 | No unnecessary costs | COMPLETE | free plans only; nothing bought |
