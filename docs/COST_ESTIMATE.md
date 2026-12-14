# Cost Estimate

No paid service has been bought or activated. Prices change, so **check each provider's current pricing page before approving**.
The design keeps the pilot inside free tiers wherever possible.

| Item | Needed for | Pilot (Khairpur Tamewali) | Growth (more cities) |
|---|---|---|---|
| Cloudflare Workers | API | Free plan likely enough for pilot traffic | Workers Paid plan (small monthly fee) for higher limits and cron reliability |
| Cloudflare R2 | Images and documents | Free tier storage and operations; no egress fees | Pay per GB stored beyond free tier |
| Cloudflare Hyperdrive | DB connection pooling | Included with Workers plans (check limits) | Same |
| Supabase Postgres | Database | Free tier possible for testing, but it pauses inactive projects and has no PITR; **Pro plan recommended before real orders** | Pro plus compute/storage add-ons |
| Domain `zahi.pk` | Already owned | No new cost for subdomains | — |
| SMS / OTP provider (Pakistan) | Phone sign-in, order SMS | Per-SMS charges; volume small in pilot | Grows with orders |
| Firebase Cloud Messaging | Push notifications | Free | Free |
| Google Play Console | Android app | One-time developer registration fee | — |
| Courier API accounts | Nationwide delivery | Usually free to open; per-parcel charges | — |
| Payment gateways (JazzCash, Easypaisa, cards) | Online payments (later) | Per-transaction fees, merchant onboarding | — |
| Off-site backup storage | Copy 3 | Small (database dumps are small at first) | Grows slowly |
| Lawyer | Terms, privacy, seller agreement | One-time | — |

Cheapest safe start: Cloudflare free + R2 free tier + Supabase Pro (for backups and no pausing) + SMS pay-as-you-go + Play Console fee.
