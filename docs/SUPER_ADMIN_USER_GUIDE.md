# Super Admin User Guide

Sign in at `/login`. The first time, scan the QR code with an authenticator app (Google Authenticator, Microsoft Authenticator)
and enter the 6-digit code. Sensitive actions ask for your password and code again if your last confirmation is older than
10 minutes ("Confirm it's you" box at the top of the page). Every change asks for a short reason and is saved in the Audit Log.

## Dashboard (`/admin`)
Today's orders, sales, pending sellers and products, open tickets, ledger health and backup status. The search box finds orders,
sellers, products and customers.

## Settings Center (`/admin/settings`)
All business settings grouped in 19 sections (general, website, mobile app, marketplace, seller, product, category, delivery,
courier, payment, commission, tax, financial, marketing, notification, customer, security, backup, integration). Each setting
explains what it does. Some can be different for one city, seller or category (override). Every change keeps history and can be
put back. Passwords and API keys are **never** entered here; the system refuses them.

## Website, branding and homepage (`/admin/config`)
Documents: Branding, Header, Footer, Menus, Announcement bar, Homepage builder, Mobile app branding, Invoice/Email/Notification
branding, Official Store. For each one:
1. **Save Draft** — nothing changes for customers.
2. **Preview** — shows the draft next to the live version and lists changed fields.
3. **Publish** — goes live on website and app within about a minute (no redeploy). Needs a reason.
4. **History / Rollback** — bring back any earlier published version.
5. **Restore Default** — loads the protected original into a draft; publish it to apply.
Changing the Android app's name or launcher icon needs a new app build and Play Store update; the screen says so.

## Official Store (`/admin/official-store`)
Default name "Zahi Bazaar Official". Edit name (English/Urdu), logo, banner, description, four colours, badge (show/hide and text),
homepage position and visibility, and active/inactive. The store keeps the same permanent id, so products, stock, orders, payments
and customer history are not affected by renaming or rebranding. Use Save Draft → Preview → Publish, or Restore Default.

## Feature Manager (`/admin/features`)
Turn features on/off for everyone, or override for one city, seller, category, platform (web/Android) or role. If a feature needs
another one (for example Guest Checkout needs COD), the system blocks or warns. **Maintenance Mode** pauses new orders and
sign-ups on the storefront; admin and seller portals keep working. Turning a feature off never changes existing orders or money.

## Cities (`/admin/cities`)
Set launch state (Coming soon, Pilot preparation, Soft launch, Active, Paused), checkout on/off and seller registration on/off per city.

## Sellers, products, orders
- **Sellers:** review documents (opened securely), accept or reject each document, approve, reject or suspend sellers.
- **Products:** approve or reject listings waiting for review.
- **Orders:** assign riders, override a status only with a reason (audited).

## Finance (`/admin/finance`)
Trial balance and accounts (must always balance), verify seller commission payments, create and pay settlements. Manual
adjustments and settlement payments need a second person (maker-checker). Records are never deleted; mistakes are reversed.

## Roles (`/admin/roles`)
System roles are locked. Create custom roles by ticking permissions, then assign a role to a staff member, optionally limited to
one city. City Managers only see their own city.

## Trash Bin (`/admin/trash`)
Deleted items wait here and can be restored. Permanent deletion is allowed only after the retention period, when nothing refers to
the item, after typing `DELETE PERMANENTLY` and confirming your password. Orders, payments, ledger, settlements and audit logs can
never be deleted. See DATA_DELETION_POLICY.md.

## Audit Log (`/admin/audit`)
Search who changed what, when, old and new values and the reason. Eligible configuration changes have a Rollback button.

## Backups (`/admin/backups`)
Shows backup history and health and lets you request a backup (password confirmation needed). Restores are done by the technical
team with the restore-test script and owner approval (BACKUP_RECOVERY.md).
