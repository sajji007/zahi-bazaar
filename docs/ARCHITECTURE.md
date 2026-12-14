# Architecture

```
Customers / Sellers / Staff / Riders
   │                                   │
   ▼                                   ▼
Website (Next.js 15, bazaar.zahi.pk)   Android app (Flutter, pk.zahi.bazaar)
   │  HTTPS JSON, Bearer JWT            │
   └──────────────► API (Hono, TypeScript) ◄──────────┘
                    Cloudflare Worker (planned) / Node server (dev)
                      │            │              │
         Hyperdrive ──┘     R2 buckets      Cron trigger (every 5 min)
              │          public / private     → jobs table
              ▼
   Supabase PostgreSQL 16 (RLS on, no direct client access)
```

## Monorepo (`pnpm` workspace)
| Path | What |
|---|---|
| `apps/api` | Backend: `src/app.ts` (routes), `src/modules/*` (HTTP), `src/services/*` (business logic), `src/lib/*` (crypto, money, errors, storage), `src/middleware`, `src/worker.ts` (Cloudflare), `src/node-server.ts` (local), `test/*` |
| `apps/web` | Customer storefront, Seller Center (`/seller`), Super Admin and City Manager portal (`/admin`), rider page (`/rider`) |
| `apps/mobile` | Flutter Android customer app |
| `db/migrations`, `db/seed` | SQL schema and seed data |
| `scripts` | Local DB, backup, restore test, logo asset generation |
| `brand` | Master logo and generated icon/favicon/splash assets |
| `docs` | These documents |

## Main design decisions
- **One backend for all clients.** Website, app and portals call the same API, so every rule (permissions, feature flags, city
  rules, prices) is enforced once on the server.
- **Workers-compatible.** No Node-only libraries in request paths; crypto uses WebCrypto; storage through an R2-style bucket
  interface (disk folder locally, in-memory in tests).
- **Database-driven configuration.** Branding, website layout, homepage, settings, features, commission and fees live in the
  database with versions; publishing bumps a revision number so clients refresh within the cache interval without a redeploy.
- **Money safety.** Integer paisa, double-entry ledger in the same transaction as the order change, idempotency keys, row locks
  for stock, maker-checker for manual finance.
- **Order model.** One customer order splits into seller orders per seller and delivery method, each with its own state machine
  (seller delivery, Zahi rider, courier, store pickup), confirmation codes for hand-over, and COD tracking.
- **Background work** uses a `jobs` table processed by the cron trigger (reservation expiry, pickup expiry, notifications
  queue), so no extra queue service is needed at the start.
- **Search** uses Postgres full-text search to avoid a paid search service.
