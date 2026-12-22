# Admin Control Matrix

Who can control what. Permissions are checked by the backend on every request; the portals only hide buttons the user cannot use.
City-scoped roles (City Manager, and any custom role assigned with a city) only see and change data in their own city.
Super Admin and Finance must use MFA (authenticator app). Sensitive actions (publishing, finance approvals, purging, backups,
role changes, security settings) also ask for the password again if the last confirmation is older than 10 minutes.

## Control areas

| Area | Screen | Main permission | Versioned / reversible | Notes |
|---|---|---|---|---|
| Settings Center | /admin/settings | settings.manage | History per setting, restore old value | 19 sections, city/seller/category overrides |
| Branding & website (header, footer, menus, announcement) | /admin/config | branding.manage, website.manage | Draft, preview, publish, history, rollback, restore default | Protected default version |
| Homepage builder | /admin/config/homepage | website.manage | Same as above | Section templates, order, city targeting |
| Official Store | /admin/official-store | official_store.manage | Same as above | Permanent store id, name never hardcoded |
| Mobile app, invoice, email, notification branding | /admin/config | branding.manage | Same as above | App name/icon change needs a new Android build |
| Feature Manager | /admin/features | features.manage | Audit log + rollback | Backend enforced, dependency checks, maintenance mode |
| Cities | /admin/cities | city.manage | Audit log | Launch state, checkout, seller registration |
| Commission and fees | /admin/commission, /admin/fees | commission.manage, fees.manage | New rule versions; old orders keep their rule | |
| Sellers, products, orders | /admin/sellers, /admin/products, /admin/orders | sellers.verify, products.moderate, orders.manage | Audit log, reasons required | |
| Official Store business (suppliers, purchases, warehouses, expenses, profit) | /admin/official-store/business | official_store.stock, official_store.finance | Corrections by a new entry, never by editing | |
| Returns and refunds | /admin/returns | returns / finance permissions | Every step recorded | |
| Support and appeals | /admin/support | support permissions | Audit log | |
| All products, categories, banners, own pages | /admin/catalogue, /admin/categories, /admin/banners, /admin/pages | products, categories, website permissions | Trash Bin, hide and show | |
| Couriers, rates, delivery zones | /admin/couriers | couriers.manage | New rate replaces the old one | |
| Reports by city | /admin/reports | reports.view | Reading only | A city manager sees the own city |
| Policies | /admin/legal | website permissions | Versions, owner approval | |
| Finance | /admin/finance | finance.*, settlements.manage | Ledger is append-only; reversals only | Maker-checker on adjustments and settlements |
| Roles | /admin/roles | roles.manage | Audit log | System roles locked; custom roles editable |
| Trash Bin | /admin/trash | trash.view, trash.restore, trash.purge | Restore any time before purge | Purge needs typed confirmation + re-auth |
| Audit log | /admin/audit | audit.view, config.rollback | Logs are never editable or deletable | Rollback for eligible config changes |
| Backups | /admin/backups | backups.view, backups.manage | Records kept permanently | |

## Permission matrix (system staff roles)

Seller roles (owner, manager, catalog, delivery) are granted per seller and work only inside their own store. Riders see only their own jobs.
Custom roles can be built from any of these permissions in **Roles**.

| Permission | What it allows | super_admin | admin_staff | finance | city_manager | support_agent |
|---|---|---|---|---|---|---|
| `audit.view` | View audit and security logs | ✓ |  |  |  |  |
| `backups.manage` | Request backups and restore tests | ✓ |  |  |  |  |
| `backups.view` | View backup status | ✓ |  |  |  |  |
| `banners.manage` | Manage banners and promotional sections | ✓ | ✓ |  | ✓ |  |
| `branding.manage` | Manage branding drafts and publishing | ✓ |  |  |  |  |
| `categories.manage` | Manage categories and brands | ✓ | ✓ |  |  |  |
| `city.manage` | Change city activation and operational switches | ✓ |  |  | ✓ |  |
| `commission.manage` | Manage commission rules | ✓ |  |  |  |  |
| `config.rollback` | Roll back configuration to an earlier version | ✓ |  |  |  |  |
| `coupons.manage` | Manage coupons and promotions | ✓ |  |  | ✓ |  |
| `couriers.manage` | Manage courier providers and rates | ✓ |  |  |  |  |
| `data.export` | Export data to CSV | ✓ | ✓ | ✓ | ✓ |  |
| `data.import` | Import data from CSV | ✓ |  |  |  |  |
| `documents.view` | View private verification documents | ✓ |  |  | ✓ |  |
| `features.manage` | Enable or disable features in the Feature Manager | ✓ |  |  |  |  |
| `fees.manage` | Manage seller fees, featured and advertising charges | ✓ |  |  |  |  |
| `finance.adjust.approve` | Approve manual financial adjustments | ✓ |  | ✓ |  |  |
| `finance.adjust.request` | Request manual financial adjustments | ✓ |  | ✓ |  |  |
| `finance.view` | View ledger and financial reports | ✓ |  | ✓ | ✓ |  |
| `flags.manage` | Enable or disable feature flags | ✓ |  |  |  |  |
| `fraud.review` | Review fraud flags | ✓ |  |  |  |  |
| `geo.manage` | Manage provinces, districts, cities, areas and delivery zones | ✓ |  |  | ✓ |  |
| `legal.manage` | Edit legal page templates | ✓ |  |  |  |  |
| `official_store.manage` | Manage Official Store branding and status | ✓ |  |  |  |  |
| `orders.manage` | Change order status on behalf of sellers | ✓ | ✓ |  | ✓ |  |
| `orders.view_all` | View orders | ✓ | ✓ | ✓ | ✓ | ✓ |
| `pages.manage` | Create and publish custom informational pages | ✓ | ✓ |  |  |  |
| `products.moderate` | Approve or reject product listings | ✓ | ✓ |  | ✓ |  |
| `refunds.approve` | Approve refunds | ✓ |  | ✓ |  |  |
| `reports.view` | View reports | ✓ | ✓ | ✓ | ✓ |  |
| `riders.manage` | Manage Zahi riders | ✓ |  |  | ✓ |  |
| `roles.manage` | Create custom roles and assign permissions | ✓ |  |  |  |  |
| `sellers.create` | Create seller accounts manually | ✓ | ✓ |  | ✓ |  |
| `sellers.manage_catalog` | Manage products on behalf of a seller (audited) | ✓ | ✓ |  |  |  |
| `sellers.verify` | Approve, reject or suspend sellers | ✓ | ✓ |  | ✓ |  |
| `sellers.view` | View seller records | ✓ | ✓ |  | ✓ | ✓ |
| `seo.manage` | Manage SEO metadata | ✓ |  |  |  |  |
| `settings.manage` | Change settings in the Settings Center | ✓ |  |  |  |  |
| `settings.view` | View the Settings Center | ✓ | ✓ | ✓ |  |  |
| `settlements.manage` | Create and pay settlements, verify commission payments | ✓ |  | ✓ | ✓ |  |
| `shipments.manage` | Book couriers, assign riders | ✓ | ✓ |  | ✓ |  |
| `staff.manage` | Manage staff accounts and roles | ✓ |  |  |  |  |
| `support.handle` | Handle support tickets | ✓ | ✓ |  | ✓ | ✓ |
| `system.health.view` | View system health | ✓ |  |  |  |  |
| `trash.purge` | Permanently delete eligible items after validation | ✓ |  |  |  |  |
| `trash.restore` | Restore deleted items | ✓ |  |  |  |  |
| `trash.view` | View the Trash Bin | ✓ | ✓ |  |  |  |
| `website.manage` | Edit header, footer, menus, homepage builder and announcement bar | ✓ |  |  |  |  |
