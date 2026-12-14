# Configurable Settings

All settings live in the database (`setting_definitions`, `setting_overrides`, `setting_history`) and are edited in
**Super Admin → Settings Center**. Each change is validated, recorded with old value, new value, person and reason, and
picked up by the website, app and API within the config refresh interval, without a redeploy.

Rules: money is stored in paisa (Rs 1 = 100). Percentages are basis points (100 bps = 1%). `null` means off/empty.
Settings marked *Re-auth* ask for the admin's password again. Settings marked *App build* only take effect after a new Android build.
**Passwords, API keys and other secrets are never stored here.** The API refuses values that look like secrets; secrets live
only in server environment secrets (see SECURITY.md).

Besides these 50 settings, these areas have their own screens with versioning: Branding, Website header/footer/menus/announcement,
Homepage builder, Official Store, Mobile app branding, Invoice/Email/Notification branding (Config documents), Feature Manager,
Commission rules, Fee rules, Cities and areas, Roles.

## Backup

| Key | Setting | Type | Default | Override scopes | Re-auth | App build | What it does |
|---|---|---|---|---|---|---|---|
| `backup.daily_retention_days` | Keep daily backups (days) | duration_days | `30` | global only | yes |  | Daily database backups older than this are removed. |
| `backup.trash_retention_days` | Keep deleted items in Trash (days) | duration_days | `30` | global only | yes |  | Eligible items in the Trash Bin can be purged after this many days. |

## Category

| Key | Setting | Type | Default | Override scopes | Re-auth | App build | What it does |
|---|---|---|---|---|---|---|---|
| `category.default_return_days` | Default return window (days) | duration_days | `7` | global only |  |  | Used for new categories. Each category can have its own window. |

## Commission

| Key | Setting | Type | Default | Override scopes | Re-auth | App build | What it does |
|---|---|---|---|---|---|---|---|
| `commission.include_shipping_default` | Charge commission on delivery fee | boolean | `false` | global only | yes |  | Default for new commission rules. |

## Courier

| Key | Setting | Type | Default | Override scopes | Re-auth | App build | What it does |
|---|---|---|---|---|---|---|---|
| `courier.default_weight_grams` | Default parcel weight (grams) | integer | `500` | global only |  |  | Used for courier rates when a product has no weight. |
| `courier.cod_remittance_days` | Expected courier COD remittance (days) | duration_days | `7` | global only |  |  | Bookings not reconciled after this many days are highlighted. |

## Customer

| Key | Setting | Type | Default | Override scopes | Re-auth | App build | What it does |
|---|---|---|---|---|---|---|---|
| `customer.max_addresses` | Saved addresses per customer | integer | `10` | global only |  |  | How many delivery addresses a customer can save. |
| `max_orders_per_hour_per_user` | Orders per hour before review | integer | `10` | city |  |  | More orders than this from one customer are flagged for human review (not blocked). |
| `max_failed_cod_before_flag` | Failed COD deliveries before review | integer | `3` | city |  |  | After this many refused COD deliveries a phone number is flagged for review. |

## Delivery

| Key | Setting | Type | Default | Override scopes | Re-auth | App build | What it does |
|---|---|---|---|---|---|---|---|
| `rider_delivery_charge` | Zahi rider delivery charge | money | `15000` | city |  |  | Charged to the customer when a Zahi rider delivers. |
| `rider_delivery_minutes` | Zahi rider delivery time (minutes) | duration_minutes | `90` | city |  |  | Estimated time shown at checkout. |
| `delivery.default_seller_charge` | Default seller delivery charge | money | `10000` | city |  |  | Used when a new seller has not set their own charge. |
| `delivery.free_delivery_above` | Platform free-delivery threshold | money | `null` | city, seller |  |  | Basket value above which platform-funded free delivery applies. Empty = off. |

## Financial

| Key | Setting | Type | Default | Override scopes | Re-auth | App build | What it does |
|---|---|---|---|---|---|---|---|
| `financial.payout_min_amount` | Minimum payout amount | money | `50000` | global only | yes |  | Seller payouts below this roll over to the next settlement. |
| `financial.refund_window_days` | Refund processing target (days) | duration_days | `7` | global only |  |  | Target time to pay approved refunds. |

## General

| Key | Setting | Type | Default | Override scopes | Re-auth | App build | What it does |
|---|---|---|---|---|---|---|---|
| `general.timezone` | Time zone | enum | `"Asia/Karachi"` | global only |  |  | Time zone used for reports, schedules and order times. |
| `general.default_locale` | Default language | enum | `"ur"` | global only |  |  | Language shown to new visitors. Customers can switch any time. |
| `general.currency` | Currency | enum | `"PKR"` | global only |  |  | All prices are in Pakistani Rupees; stored internally in paisa. |
| `general.support_phone` | Support phone | phone | `null` | city |  |  | Shown on the website, app and invoices. |
| `general.support_email` | Support email | email | `null` | global only |  |  | Shown on the website, app and invoices. |
| `support_whatsapp` | Support WhatsApp link | url | `null` | city |  |  | WhatsApp link customers can tap for help. |

## Integration

| Key | Setting | Type | Default | Override scopes | Re-auth | App build | What it does |
|---|---|---|---|---|---|---|---|
| `integration.sms_provider` | SMS provider | enum | `"none"` | global only | yes |  | Which SMS service sends OTPs. API keys are kept in server secrets, never in this screen. |
| `integration.courier_api_mode` | Courier integration mode | enum | `"manual"` | global only | yes |  | Manual until a courier API account is approved and connected. |

## Marketing

| Key | Setting | Type | Default | Override scopes | Re-auth | App build | What it does |
|---|---|---|---|---|---|---|---|
| `marketing.max_discount_bps` | Maximum coupon discount | percent_bps | `5000` | city |  |  | Highest percentage any coupon may give. |
| `marketing.welcome_coupon_code` | Welcome coupon code | text | `null` | city |  |  | Coupon offered to new customers. Leave empty for none. |

## Marketplace

| Key | Setting | Type | Default | Override scopes | Re-auth | App build | What it does |
|---|---|---|---|---|---|---|---|
| `marketplace.min_order_value` | Minimum order value | money | `0` | city, seller |  |  | Smallest basket a customer can check out. Sellers can set higher minimums. |
| `reservation_minutes` | Stock hold for unconfirmed orders (minutes) | duration_minutes | `2880` | city |  |  | How long stock stays reserved while a seller has not confirmed the order. |
| `pickup_expiry_hours` | Pickup waiting time (hours) | duration_hours | `72` | city, seller |  |  | How long a ready-for-pickup order waits before it expires. |
| `marketplace.customer_cancel_until` | Customer can cancel until | enum | `"confirmed"` | global only |  |  | Last order stage at which a customer can cancel from the app. |

## Mobile App

| Key | Setting | Type | Default | Override scopes | Re-auth | App build | What it does |
|---|---|---|---|---|---|---|---|
| `mobile.min_supported_version` | Minimum Android app version | text | `"1.0.0"` | global only |  |  | Older app versions are asked to update. |
| `mobile.force_update_message_en` | Update message (English) | text | `"A new version of Zahi Bazaar is available. Please update."` | global only |  |  | Shown when an update is required. |
| `mobile.app_display_name` | Android app name under the icon | text | `"Zahi Bazaar"` | global only |  | yes | Changing the name under the launcher icon needs a new Android build and Play Store update. |

## Notification

| Key | Setting | Type | Default | Override scopes | Re-auth | App build | What it does |
|---|---|---|---|---|---|---|---|
| `notification.order_sms` | Send order SMS | boolean | `false` | global only | yes |  | Needs an SMS provider and its cost approval before turning on. |
| `notification.quiet_hours` | Marketing quiet hours | json | `{"end": "08:00", "start": "22:00"}` | global only |  |  | No marketing notifications in this window. |

## Payment

| Key | Setting | Type | Default | Override scopes | Re-auth | App build | What it does |
|---|---|---|---|---|---|---|---|
| `payment.cod_max_order_value` | Maximum COD order value | money | `null` | city, seller, category |  |  | Orders above this need another payment method. Empty = no limit. |
| `payment.bank_transfer_instructions_en` | Bank transfer instructions | text | `""` | global only |  |  | Shown to customers who choose bank transfer. Do not paste passwords here. |

## Product

| Key | Setting | Type | Default | Override scopes | Re-auth | App build | What it does |
|---|---|---|---|---|---|---|---|
| `product.require_moderation` | Review new products before they go live | boolean | `true` | category, seller |  |  | When on, new and edited listings wait for approval. |
| `product.max_images` | Images per product | integer | `8` | category |  |  | Maximum images a seller can upload for one product. |
| `product.low_stock_default` | Default low-stock alert | integer | `5` | global only |  |  | Sellers are alerted when available stock falls to this number. |

## Security

| Key | Setting | Type | Default | Override scopes | Re-auth | App build | What it does |
|---|---|---|---|---|---|---|---|
| `security.session_days` | Stay signed in (days) | duration_days | `30` | global only | yes |  | How long a login lasts without activity. |
| `security.reauth_minutes` | Re-confirm password after (minutes) | duration_minutes | `10` | global only | yes |  | Sensitive admin actions ask for the password again after this time. |
| `security.max_failed_logins` | Failed logins before lock | integer | `5` | global only | yes |  | Account is locked for 15 minutes after this many wrong passwords. |

## Seller

| Key | Setting | Type | Default | Override scopes | Re-auth | App build | What it does |
|---|---|---|---|---|---|---|---|
| `seller.default_credit_limit` | Default commission credit limit | money | `2000000` | city | yes |  | Unpaid commission allowed before new orders pause. Existing orders are never affected. |
| `seller.default_commission_due_days` | Commission due days | duration_days | `7` | city | yes |  | Days a seller has to pay commission collected on cash orders. |
| `seller.commission_free_trial_days` | Commission-free trial (days) | duration_days | `0` | city | yes |  | New sellers pay no commission for this many days after approval. |
| `seller.settlement_frequency` | Settlement frequency | enum | `"weekly"` | city, seller | yes |  | How often seller payouts are prepared. |

## Tax

| Key | Setting | Type | Default | Override scopes | Re-auth | App build | What it does |
|---|---|---|---|---|---|---|---|
| `tax_bps` | Sales tax at checkout | percent_bps | `0` | city, category | yes |  | Applied to item value at checkout. Confirm the rate with your tax adviser. |
| `tax.prices_include_tax` | Prices already include tax | boolean | `true` | global only | yes |  | When on, tax is shown as included rather than added. |

## Website

| Key | Setting | Type | Default | Override scopes | Re-auth | App build | What it does |
|---|---|---|---|---|---|---|---|
| `website.products_per_page` | Products per page | integer | `24` | global only |  |  | How many products a search or category page shows at once. |
| `website.config_cache_seconds` | Config refresh interval (seconds) | integer | `60` | global only |  |  | How quickly website and app pick up published changes. |
