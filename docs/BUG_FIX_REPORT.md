# Bug Fix Report

Date: 2026-12-22, branch `pilot-v1`. 26 defects found, 26 fixed, all live since 2026-12-22.

| # | Defect | Effect | Fix proven by |
|---|---|---|---|
| 1 | Wrong reset codes not counted | account could be taken over | hardening.test |
| 2 | Reused old login token did not end the session | stolen login stayed alive | hardening.test |
| 3 | Authenticator code usable twice | weaker second step | hardening.test |
| 4 | Request limits per server only | limits could be passed | hardening.test |
| 5 | 11 outside packages with known problems | various | pnpm audit |
| 6 | Rider's cash in hand always showed 0 | cash could go unnoticed | hardening.test |
| 7 | Part-cancelled order kept the old cash amount | customer asked for too much | hardening.test |
| 8 | Unconfirmed orders held stock for ever | items looked sold out | hardening.test |
| 9 | Official Store sales and cost not in the ledger | no profit figure | official.test |
| 10 | Commission limit never paused a shop, nor reopened it | rule had no effect | hardening.test |
| 11 | About 30 settings changed nothing | owner misled | hardening.test, CONFIGURABLE_SETTINGS.md |
| 12 | A limit could not be emptied again | setting stuck | hardening.test |
| 13 | "Tax included" ignored; rule for commission on delivery ignored | wrong totals | hardening.test, unit.test |
| 14 | Flash price only at checkout; ignored its switch | list and bill differed | promotions.test |
| 15 | Announcement, footer, menu, colours and own pages could be published but the site ignored them | screens without effect | desk-flow.py |
| 16 | No screen to add Official Store products | store unusable | promotions.test |
| 17 | Features that are not built could be switched on | false promise to customers | promotions.test |
| 18 | Two staff addresses did not refuse outsiders first | no data leaked | access.test |
| 19 | Return photos not checked, no request size limit, one table without row security, links without index | hardening | access.test, schema count |
| 20 | Older stock not written in a warehouse would have blocked delivery (found while building) | orders stuck | official.test |
| 21 | Giving an accepted order to delivery staff failed with an error | team feature broken | seller-manage.test |
| 22 | City managers could not open the sales report on their first page | error for staff | seller-manage.test |
| 23 | Barcode could be stored but never entered | field useless | seller-manage.test |
| 24 | Website settings could only be edited as code | owner could not use them | desk-flow.py |
| 25 | After fix 3, the Windows demo's first admin login was refused for 30 seconds (caught by the Windows build check) | demo looked broken | Windows demo self-test |
| 26 | Live site only: more database connections than Supabase allows, so a page sometimes answered 500 (older than this work) | a part of the page stayed empty | site-check.yml, unit.test |
