# Performance Audit Report

Date: 2026-12-22. Measured on the 2-core development machine with a local Postgres. **The live site was not measured**, and real phones on real networks are slower
because of distance and signal.

## 20,000 products (12 calls each)

| Page's data | Usual | Slowest |
|---|---|---|
| Homepage | 4 ms | 22 ms |
| Popular products | 34 ms | 37 ms |
| Search by word | 29 ms | 31 ms |
| Sort by price under a limit | 269 ms | 276 ms |
| One product | 5 ms | 12 ms |
| Sitemap | 18 ms | 28 ms |

20 people searching at once: 67 answers a second, 95% within 500 ms. An earlier run the same day with 30,000 orders gave: my orders 6 ms, shop dashboard 39 ms, shop report 24 ms.

Sorting by price is the slow one because flash sale prices are worked out for each product. It is fine for the pilot; above about 50,000 products it needs a stored price.

## Size

| Part | Compressed | Limit on the free plan |
|---|---|---|
| Website server | 1,267 KB | 3,072 KB |
| API server | 263 KB | 3,072 KB |

## Changed

25 indexes, automatic jobs split so the heavy ones run hourly, photos shrunk before upload and kept by browsers for a year.

## Open

- Photos have one size for all screens; smaller copies need Cloudflare image service (paid) or work in the upload step.
- The free plan allows 10 ms of computing per request. Password checking is the heaviest; watch it on the live site.
- No Lighthouse score, no phone network test, no outside alarm when the site is down.
