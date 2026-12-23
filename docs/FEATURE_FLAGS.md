# Feature Flags

Managed in **Super Admin → Feature Manager**. Stored in `feature_flags` and `feature_flag_overrides`.
Every flag is enforced by the backend (a request for a disabled feature gets HTTP 403 `feature_disabled`), not only hidden in the UI.

**How a value is resolved:** the global switch is the starting value. Overrides that apply to the request (its city, seller, category,
platform web/android, role) are then checked: if any applicable override says OFF the feature is off (safety first); otherwise if any says
ON it is on. Finally every flag it depends on must also be on. Removing an override returns to the global value.
A flag can only be turned on when the flags it depends on are on. Turning off a flag that others depend on shows a warning
and needs *force*. Disabling a feature never changes existing orders, payments or ledger entries; it only stops new use.
`maintenance_mode` pauses new orders and sign-ups on the storefront; reading, admin portals and in-flight order handling keep working.

**Not built yet, so the switch refuses to turn on:** `online_payments`, `referral_system`, `loyalty_program`, `sponsored_products`, `franchise_features`, `product_videos`.

| Category | Key | Name | Default | Depends on | Override scopes | Description |
|---|---|---|---|---|---|---|
| marketplace | `official_store` | Official Store | ON | — | city, platform | Platform-owned Zahi Bazaar Official store |
| marketplace | `local_marketplace` | Local Shopping | ON | — | city, platform | Local city marketplace |
| marketplace | `nationwide_marketplace` | Nationwide Shopping | ON | — | city, platform | Shop Pakistan browsing of nationwide products |
| delivery | `seller_self_delivery` | Seller Self Delivery | ON | local_marketplace | city, seller | Seller-managed local delivery |
| delivery | `zahi_rider_network` | Platform Rider Delivery | OFF | local_marketplace | city | Optional Zahi rider network |
| delivery | `courier_delivery` | Courier Delivery | OFF | nationwide_marketplace | city, seller, category | Nationwide courier checkout (manual courier management stays available to admins) |
| delivery | `store_pickup` | Store Pickup | OFF | — | city, seller | Store pickup |
| payments | `cod` | Cash on Delivery | ON | — | city, seller, category | Cash on Delivery |
| payments | `online_payments` | Online Payments | OFF | — | city, platform | JazzCash / Easypaisa / card gateways |
| payments | `bank_transfer` | Bank Transfer | OFF | — | city | Bank transfer with manual verification |
| marketing | `coupons` | Coupons | ON | — | city, seller | Coupons |
| marketing | `flash_sales` | Flash Sales | ON | — | city, seller, category | Flash sales |
| marketing | `referral_system` | Referral Program | OFF | — | city | Referral program |
| marketing | `loyalty_program` | Loyalty Program | OFF | — | city | Loyalty points |
| customer | `wishlist` | Wishlist | ON | — | platform | Customer wishlist |
| customer | `product_reviews` | Product Reviews | ON | — | category, seller | Customers can review products they bought |
| customer | `seller_reviews` | Seller Reviews | ON | — | seller | Customers can rate the seller after delivery |
| marketing | `sponsored_products` | Sponsored Products | OFF | — | city | Paid sponsored listings |
| marketing | `featured_stores` | Featured Stores | ON | — | city | Featured stores on the homepage |
| customer | `customer_support` | Customer Support | ON | — | platform | Support tickets for customers and sellers |
| accounts | `seller_registration` | Seller Registration | ON | — | city, platform | New seller sign-ups |
| accounts | `customer_registration` | Customer Registration | ON | — | city, platform | New customer sign-ups |
| accounts | `guest_checkout` | Guest Checkout | OFF (fixed) | cod | city | Checkout without an account. Refuses to turn on: the owner's rule is that an order needs an account |
| system | `maintenance_mode` | Maintenance Mode | OFF | — | platform | Storefront shows a maintenance notice; ordering is paused. Admin portals keep working. |
| marketplace | `product_videos` | Product Videos | OFF | — | category | Product video uploads |
| customer | `chat` | Customer-Seller Chat | ON | — | city | Customer-seller chat |
| system | `franchise_features` | Franchise Features | OFF | — | city | City franchise operations |
| system | `future_integrations` | Zahi Integrations | OFF | — | seller | Zahi POS / ZDM / Khata integrations |
| delivery | `live_gps_tracking` | Live GPS Tracking | OFF | zahi_rider_network | city | Live rider GPS tracking |

Flags that are OFF and need owner approval or a provider before turning on: `online_payments`, `bank_transfer` (needs verified
bank details), `courier_delivery` (courier account), `zahi_rider_network` (riders hired), `live_gps_tracking`, `referral_system`,
`loyalty_program`, `sponsored_products`, `franchise_features`, `future_integrations`, `product_videos`.

## Switches that only show or hide a part of the website and app

All start ON.

| Key | What it shows |
|---|---|
| `show_topbar_message` | Top line message |
| `show_sell_link` | Sell on Zahi Bazaar / Seller Center |
| `show_rider_link` | Rider link |
| `show_language_switch` | Language button |
| `show_search` | Search box |
| `show_city_picker` | City picker |
| `show_category_menu` | Category bar |
| `show_login_button` | Log in button |
| `show_cart_button` | Cart button |
| `show_footer` | Website footer |
| `show_footer_admin_link` | Admin link in footer |
| `show_policy_links` | Policy links |
| `show_home_banners` | Home page banners |
| `show_local_stores` | Shops in your city (home) |
