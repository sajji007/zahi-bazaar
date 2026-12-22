# Security Audit Report

Date: 2026-12-22, branch `pilot-v1`. Method: reading the code, and tests that attack the running API on a real Postgres. This was **not** an outside
penetration test, and the live site was not attacked or changed. No secrets or customer data appear here.

## Findings

| # | Finding | Severity | State | Proof |
|---|---|---|---|---|
| S1 | Wrong password-reset codes were not counted (the count was rolled back with the error), so a 6-digit code could be guessed | High | Fixed | hardening.test "counts wrong password-reset codes…" |
| S2 | Using a stolen old refresh token should end the session; that step was rolled back too | High | Fixed | hardening.test "an old refresh token ends the session for good" |
| S3 | An authenticator code could be used twice inside its 30 seconds | Medium | Fixed | hardening.test "an authenticator code works only once" |
| S4 | Request limits lived in each server's memory, so they were loose on Cloudflare | Medium | Fixed | hardening.test "counted in the database…" |
| S5 | 11 known problems in outside packages | Medium | Fixed | `pnpm audit`: No known vulnerabilities found |
| S6 | Two staff addresses answered 404/422 to outsiders instead of refusing first (no data came out) | Low | Fixed: one door for all `/v1/admin/*` | access.test "every admin address refuses…" |
| S7 | A return could name a photo that was not the customer's | Low | Fixed | customer.ts key check |
| S8 | No upper size for a request body | Low | Fixed | app.ts |
| S9 | One technical table had no row security | Low | Fixed | 0 of 109 tables without it |
| S10 | Refresh token is kept in the browser's local storage. A script injected into the site could read it | Low | **Open, accepted**: no injection hole found; tokens rotate and end on reuse. Moving to a cookie needs one shared domain for site and API | review |
| S11 | Staff cannot be alerted outside the app when something is attacked; events are only recorded | Low | **Open** | KNOWN_LIMITATIONS |
| S12 | The GitHub repository is readable by anyone if it is public | Medium | **Owner**: make it private | PENDING_OWNER_DECISIONS |

## Added later the same day

Login by email: codes are stored as hashes, work 10 minutes and 5 tries, at most 3 in 15 minutes; the answer never tells whether an account exists; changing the
email needs the password; a new password ends all sessions. The staff page answers a customer exactly like an unknown person. The email key is a server secret.

## Checked areas

| Area | Result |
|---|---|
| Passwords | PBKDF2-SHA256 with a salt per person; lock after repeated wrong tries |
| Shops apart from each other | every shop address tried as visitor, customer and another shop's owner: refused |
| Cities apart from each other | a city manager gets an empty list, 403 on another city's order and report |
| Super Admin only actions | tried with ordinary roles: refused; sensitive ones also ask for the password again |
| SQL injection | all queries pass values as parameters |
| XSS / CSRF | React escaping, escaped page data, strict headers; login travels in a header, not a cookie |
| Uploads | type read from content, SVG refused, size limits, papers private |
| Money | append-only ledger, second person for corrections, refunds and payouts recorded |
| Secrets | only in server secrets; settings refuse anything that looks like one |

Weekly payouts are prepared by the system, so with one owner the same person can approve and pay. With a second finance person this can be split.
