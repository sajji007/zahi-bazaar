# Feature Gap Analysis

_Made by `scripts/audit-matrix.py` from `docs/audit/requirements.txt`. Change the list, then run the script._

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

Everything below is not finished. Why it is open, and who has to act, is in PENDING_OWNER_DECISIONS.md where a decision or an account is needed.

## NOT IMPLEMENTED (3)

| Phase | Module | Requirement | What is missing |
|---|---|---|---|
| 5 | Feature switches enforced by the server | Referral Program | switch refuses to turn on (promotions.test); rewards need the owner's rules |
| 5 | Feature switches enforced by the server | Loyalty Program | switch refuses to turn on; point values need the owner's rules |
| 5 | Feature switches enforced by the server | Sponsored Products | switch refuses to turn on; prices need the owner's decision |

## BLOCKED (2)

| Phase | Module | Requirement | What is missing |
|---|---|---|---|
| 5 | Settings Center | Integrations | every outside service needs an account; switches refuse to turn on (hardening.test SMS) |
| 5 | Feature switches enforced by the server | Online Payments | needs a payment company account; switch refuses to turn on |

## PARTIALLY COMPLETE (36)

| Phase | Module | Requirement | What is missing |
|---|---|---|---|
| 3 | Customer platform | Customer notifications | In-app list, unread count and browser push work (chat-push.test); the Android app on a closed phone needs Firebase |
| 3 | Customer platform | Returns and refunds | Return with photos, answer, refund and stock work (orders.test, official.test, desk-flow.py); replacement instead of money is not built; the app cannot attach photos |
| 5 | Universal record controls | Duplicate | products only (promotions.test 'a copied product is a draft without stock') |
| 5 | Universal record controls | Reorder | homepage parts, menus, categories, banners; not cities or custom pages |
| 5 | Universal record controls | Bulk Actions | banners and the product file only; no tick-many on orders, sellers or products |
| 5 | Universal record controls | Import | products (CSV) only |
| 5 | Settings Center | Android app settings | smallest allowed version and app switches work; name and icon need a new build |
| 5 | Settings Center | Payments | cash and checked bank transfer; online payment blocked |
| 5 | Settings Center | Marketing | coupons, flash sale, featured shops; referral, loyalty and sponsored products not built |
| 5 | Settings Center | Notifications | in-app and browser push; SMS and e-mail not connected |
| 5 | Homepage and website content | Promotional sections | banners and text blocks on own pages; no free promotional block type on the homepage |
| 5 | Homepage and website content | Supported layouts | the 'layout' value can be saved but the website shows one layout per part |
| 5 | Feature switches enforced by the server | Global, city and seller-level configuration | global and city in every place; shop- and category-level at checkout and in admin, not in every list |
| 6 | Permissions | Create | create and edit share one 'manage' permission in most areas |
| 7 | Cities | Optional GPS-assisted detection | 'nearest town' button uses the browser location; built, not tried with a real phone's GPS; not in the app |
| 8 | Delivery models | 3. Third-party Courier Delivery | booking by hand works; no courier company is connected |
| 8 | Courier management | Courier status | staff move the order's status by hand; no separate list of courier steps |
| 8 | Courier management | Return shipment | the order can be marked returned; no tracking number for the way back |
| 8 | Courier management | Courier reconciliation | courier.test: cash owed goes back to zero when paid; by company, not parcel by parcel |
| 8 | Courier management | Interface for a later courier API | provider table and switch exist; no adapter written because no company is chosen |
| 9 | Commission and finance | Featured product charges | can be charged by hand as a fee; not tied to a sponsored product |
| 9 | Commission and finance | Advertising revenue | can be charged by hand as a fee; there is no advertising product |
| 9 | Commission and finance | COD reconciliation | riders exact (orders.test); couriers by amount only |
| 9 | Commission and finance | No invented rates | a 5% default commission was already in the first database file; the owner has to confirm it. Tax, fees and courier rates start empty |
| 10 | Android | Notifications | in-app messages and browser push; push of the Android app needs Firebase |
| 10 | Android | Build configuration | APK and AAB build on CI; the owner's upload key is missing, so the AAB is not for Play |
| 10 | Website | Performance | server answers measured; no Lighthouse or live-site measurement |
| 10 | Website | Accessibility | labels, focus rings, reduced motion; no formal check with a screen reader |
| 10 | Website | English and Urdu | customer pages and app in both; shop and admin screens are Roman Urdu and English |
| 11 | Backup | Automated database backups | daily through the Windows app, only while it is open; script needs a computer to run on |
| 11 | Backup | Separate backup storage | second copy tested on one machine; a real second place needs the owner |
| 11 | Backup | Practical 3-2-1 strategy | written and scripted; third copy needs a place chosen by the owner |
| 13 | Performance and infrastructure | Image optimization | shrunk before upload; one size for all screens |
| 13 | Performance and infrastructure | CDN configuration | Cloudflare in use on the live site; not measured from here |
| 13 | Performance and infrastructure | Mobile loading speed | not measured on a phone network |
| 13 | Performance and infrastructure | Monitoring | health page and logs; nobody is alerted from outside |
