# Database Audit Report

Date: 2026-12-22. Counted from a real database with migrations 0001 to 0016 and all seeds.

| Item | Count |
|---|---|
| Tables | 109, all with row security (107 of ours plus 2 for bookkeeping of migrations) |
| Foreign keys | 201 |
| Checks | 189 |
| Unique constraints | 44 |
| Indexes | 238 |
| Triggers | 17 |

## What was wrong and changed

- `0013` people's last authenticator step, shared request limits, product schedule, low-stock mark; open orders got seven fresh days so the new automatic
  clean-up does not cancel them at once.
- `0014` suppliers, warehouses, purchases, stock events, supplier payments and expenses of the Official Store.
- `0015` one price function for list, product page and checkout; categories that stay local; order of cities.
- `0016` 25 indexes on links that grow with use and had none.

## Safety

- A migration file runs once and is locked by its checksum; changes go in a new file. New files only add; no table or column with data is removed.
- **Upgrade tried on a copy of what `main` creates, with demo data:** users 8, orders 3, products 20, the ledger total 10,850 and stock 948 were the same before and after.
  The live database itself was not touched, so take a backup before going live.
- There are no "down" files. Going back means restoring the backup made just before.
- The Windows app's database (PGlite) takes all migrations and seeds.

## Duplicates and races (tested)

The same order twice, two people on the last unit, a repeated purchase receipt, supplier payment or shop fee: each counts once. The ledger refuses edits and stays balanced.
