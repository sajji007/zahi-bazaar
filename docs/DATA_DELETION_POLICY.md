# Data Deletion Policy

Zahi Bazaar never loses business history by accident. Deleting is a three-step, reversible process for ordinary items, and
impossible for permanent records.

## 1. Soft delete → Trash Bin
- "Delete" in any admin screen sets `deleted_at` and moves the item to **Super Admin → Trash Bin**. The item disappears from the
  storefront and normal lists, but nothing is erased.
- Before deleting, the system checks **active dependencies** and refuses with a plain message, for example: a category with
  sub-categories or listed products, a brand used by live products, an area or delivery zone that sellers still deliver to, a
  courier with unreconciled parcels, an image still used by a product, store, banner or published page.
- Some items are also switched off when deleted: products are archived, coupons and promotions deactivated, zones and couriers
  made inactive.
- Every delete records who, when, what and the reason in the audit log.

## 2. Restore
- Anyone with `trash.restore` can restore an item from the Trash Bin at any time before it is purged. It returns exactly as it was.

## 3. Permanent purge (restricted)
- Needs `trash.purge`, the password re-confirmed within the last 10 minutes, and typing `DELETE PERMANENTLY`.
- Allowed only after the retention period (`backup.trash_retention_days`, default 30 days) and only if **nothing at all** still
  refers to the item, including history: a product that appears on any order or review is kept forever; a coupon that was ever
  redeemed is kept; shared media still referenced anywhere is kept.
- Legal pages can be soft-deleted and restored but never purged.

## Never deletable (through any screen or API)
Orders, seller orders, order items, payments, refunds, settlements, ledger transactions and entries, commission payments,
financial adjustments, rider cash handovers, courier remittances, audit logs, security events, setting history, legal page
versions and backup records. Mistakes in these are corrected with **reversals, adjustments (maker-checker) or archiving**, never by
deleting. The database also blocks updates to the protected default versions of configuration documents.

## Customer account deletion
Customers can request deletion from their account (`POST /v1/auth/deletion-request`, stored in `account_deletion_requests`).
**Today the request is only recorded; staff handle it.** The planned process anonymises personal details while orders and
financial records stay, because tax and accounting rules require them. An automatic anonymisation job is not built yet. The legal retention periods must be confirmed by the owner's lawyer.

## Backups
Deleted data still exists in backups until those backups expire (`backup.daily_retention_days`, default 30 days).
