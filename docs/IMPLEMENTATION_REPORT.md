# Implementation Report

Date: 2026-12-22. Branch `pilot-v1`; the state before the audit is kept in branch `checkpoint-2026-12-22-before-audit`. `main` and the live site were not changed.

## Built or completed

| Area | What is new |
|---|---|
| Official Store | suppliers, purchases in parts, warehouses, transfers, damage, average cost, expenses, supplier payments, profit page; run from the normal shop screens |
| Money | finance desk, customer bank transfers checked by staff, weekly payouts prepared by the system, shop fees, commission limit that pauses and reopens a shop |
| Orders | unconfirmed orders end by themselves, part cancel, returns with photos and staff decision, refunds list, choosing who delivers |
| Products | flash sale, copy, schedule, sizes and colours, SKU and barcode, file in and out, local-only categories |
| Customers | saved items, support, own pages, city pages, recently viewed, nearest town, featured shops |
| Admin | returns, support, all products, categories, banners, own pages, couriers and zones, fees, reports by city, plain forms for homepage, announcement, menus, footer and colours |
| Security | see SECURITY_AUDIT_REPORT.md |
| Android 1.1.0 | saved items, messages, help, returns, notice when the app is too old |
| Search engines | titles, product data, sitemap, sharing pictures |

## Changes people will notice when it goes live

- A new visitor sees Urdu first; the switch to English is at the top.
- An order the shop does not confirm within 48 hours is cancelled and the stock is free again. Orders already open get seven days.
- A shop whose unpaid commission passes the limit gets no new orders until it pays.
- Collecting from the shop is off until the owner turns it on.

## Going live, when approved

Backup first, then merge `pilot-v1` into `main` and run the Staging workflow. Way back: the checkpoint branch and that backup.
