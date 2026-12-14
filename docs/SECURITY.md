# Security

## Accounts and sessions
- Passwords hashed with PBKDF2-SHA256 (WebCrypto), per-user salt. Account locks after `security.max_failed_logins` (default 5) for 15 minutes.
- Access token: HS256 JWT, 15 minutes. Refresh token: random, stored hashed, rotated on every use, revocable per session.
- Web keeps the access token in session storage and the refresh token in local storage; the Android app keeps the refresh token in
  Android Keystore-backed secure storage.
- MFA (TOTP authenticator) is required for Super Admin and Finance before any staff action. MFA secrets are encrypted at rest.
- Re-authentication (password + code when MFA is on) within 10 minutes is required for publishing config, finance approvals,
  purging, backups, role and security changes.
- OTP: provider is configurable; development console provider is refused in production; OTP requests are limited (3 per 15 minutes).

## Authorisation
- Role-based permissions checked on the server for every route; City Manager and custom city roles are scoped to one city in
  queries, not just in the UI. Seller staff can only reach their own seller. Riders only their own assignments.
- Feature flags and maintenance mode are enforced on the server.
- Database: RLS enabled on all tables and privileges revoked from Supabase `anon` and `authenticated`, so the public Supabase key
  cannot read anything. Only the API's server connection (via Hyperdrive) is used.

## Data protection
- Settlement bank details and MFA secrets encrypted with AES-256-GCM (`DATA_ENCRYPTION_KEY`).
- Seller documents and payment receipts are stored in a private bucket and served only to the owner and authorised reviewers,
  with `Cache-Control: no-store`. Public bucket accepts only JPG/PNG/WebP, checked by file content; SVG refused.
- No card numbers, CVV or gateway secrets are stored anywhere in the clients. Online payments are not integrated yet.
- Settings and config documents refuse values that look like secrets (keys, tokens, passwords, private keys).
- CSV export neutralises spreadsheet formulas.

## Secrets (never in the repo, never in settings screens)
| Secret | Where it lives |
|---|---|
| `JWT_SECRET`, `DATA_ENCRYPTION_KEY` | Cloudflare Worker secrets (`wrangler secret put`) |
| Database password | Hyperdrive configuration |
| SMS, FCM, courier, payment provider keys | Worker secrets, added when each provider is approved |
| Backup encryption passphrase | File on the backup host, outside the repo and database |
| Android upload keystore | Owner's machine / Play App Signing; `key.properties` is git-ignored |

## Web and transport
- HTTPS only (HSTS), `X-Content-Type-Options`, `X-Frame-Options DENY`, strict referrer policy, no `X-Powered-By`; CORS allow-list.
- Android app blocks cleartext HTTP and disables backup of app data.
- Request IDs on every response; security events (failed logins, lockouts, rate limits, MFA) logged in `security_events`.

## Fraud and abuse
- Rate limits on auth and checkout; fraud flags for too many orders per hour and repeated refused COD deliveries (review, not auto-block).
- Seller credit limit on unpaid commission pauses new orders, never existing ones.

## Not done yet
TOTP replay protection, shared rate-limit store for Workers, penetration test, dependency audit in CI. See KNOWN_LIMITATIONS.md.
