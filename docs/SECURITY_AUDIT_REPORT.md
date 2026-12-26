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

## 26 December 2026, before a larger launch

Method: automatic attacks on all addresses of the API (`apps/api/test/security.test.ts`, runs with every change), reading the code, a real browser. Not an outside penetration test; the live site was not attacked.

| # | Finding | Severity | State |
|---|---|---|---|
| T1 | New personal facts (following, collected coupons) had been put into pages that are kept near all visitors for 30 seconds, so one customer's could have reached another. Found before going live | High | Fixed: asked separately; a test compares every kept page with and without a login |
| T2 | The staff's note on an item (`moderation_note`) and deletion facts were part of the public item page. **This is so on the live site until this update** | Low | Fixed |
| T3 | No content security policy: a script slipped into a page could have sent a login elsewhere | Medium | Fixed: pages may talk only to our own server; eases S10 |
| T4 | Limits per internet address (10 new accounts an hour, 20 logins in 15 minutes) would have locked out customers of a mobile company who share one address | Medium (launch) | Fixed: wider per address; guessing is stopped per account |
| T5 | Changing an item without sending its title ended in a server error | Low | Fixed |
| T6 | A page asked the server up to 80 times, so the free daily allowance would have ended after about 1,200 first visits, and one person with a script could use it up | High (launch) | Eased: about 14 requests; files are given out without the server. A paid plan is still needed for a big launch |
| T7 | Passwords are hashed with 10,000 rounds because the free plan allows 10 ms of computing | Medium | **Open**: 100,000 rounds as soon as the paid Workers plan is on (one line; old passwords are renewed at the next login if that is added) |
| T8 | The repository is public (S12) | Medium | **Owner**. The apps are downloaded from its releases, so another place for the files comes first |
| T9 | Someone who knows an account's number or email can lock it for 15 minutes with five wrong passwords | Low | **Open**, usual trade-off |

The new page policy (T3) would have stopped file downloads and identity pictures inside the installed seller, rider and admin apps, which read such files through `blob:`. Found before going live, allowed, and guarded by `scripts/e2e/apps-csp.py`, which runs the apps' own script.

Checked and in order: every non-public address refuses visitors; another shop's items, orders, coupons, deals, requests, papers and staff cannot be reached through one's own shop; another customer's orders, chats, addresses neither; prices from the
client are ignored; forged, changed and unsigned logins; logout and stopped accounts end at once; signing up with a higher role; the same coupon or coins in several orders at the same moment; rubbish on every address as visitor, customer, shop and
admin (no crash); no known problems in outside packages; no secret in the git history; restore of an encrypted backup (rehearsal).
