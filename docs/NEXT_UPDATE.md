# Next update: the owner's list

**30 Dec 2026: the admin list (commission, finance, rider, shop, item, backup) is built and tested; not live.** See PROJECT_STATUS.md.

**26 Dec 2026: A to T, the agreement, the legal parts and the clean-up of papers are built and tested; not live.** He also asked (01:49) to plan for a big launch and to look at cyber security: see SECURITY_AUDIT_REPORT.md, part "26 December".

**Points 1 to 17 are live since 25 Dec 2026, 22:50.** Order times as shown to him: food 15 min, water and grocery 1 hour, the rest 1 day.

The owner goes through the admin panel part by part and collects points here. **Final and to be built (his word, 25 Dec 2026, 20:46). Built together, shown in pictures, live only with his yes.**

1. **"Rider banein"** (approved 25 Dec 2026). In the customer's Account (website and app): apply as a rider with city, vehicle and a photo of the identity card (private, like a shop's documents).
   The owner gets a notification and approves or rejects, like a shop. Its own On/Off switch. "My deliveries" also in the app (today only on the website). Show him a picture before it goes live.
2. **Home page position of the Official Store** (his question, 25 Dec 2026): the number "Homepage position" on the branding page changes nothing; the real order comes from the homepage sections. Remove the number or make it work.
3. **Official Store branding page** (he got stuck, 25 Dec 2026): choosing a logo or banner looks finished but needs Save Draft and Publish as well, and the small note is easy to miss. Make a chosen picture show at once and go live with one clear button, in Roman Urdu, or send him to Meri dukaan. An old draft must not undo what was saved in Meri dukaan.
4. **"Login yaad rakhein" tick on the login page** (25 Dec 2026): ticked = this phone stays logged in, no login again and again; not ticked = nothing is kept and the login ends when the app closes. Admin app first, the same for customer and shop. Keep a long login on the phone, never the password itself. Logout, a password change and "end all logins" must still end it.
   Seen in the code: a login should already last 30 days, but `app/admin/layout.tsx` treats ANY failure of /auth/me (no internet for a moment, server busy) as logged out and goes to the login page; and a refresh whose answer never arrives (app closed at that moment) makes the next one look like a stolen token, which ends the login. Fix both and test them.
5. **Seller app** (approved 25 Dec 2026; three apps in all: Zahi Bazaar for customers, Zahi Bazaar Seller, Zahi Bazaar Admin): in the customer app "Open your shop" opens the browser, where the person is not logged in and sees only one line ("Please log in..."); he found this broken. Plan: a separate "Zahi Bazaar Seller" app on the base of `apps/admin-android` (own package, same signing key): apply for a shop, items with the camera, orders with a ring, chat, earnings. Same account as in the customer app. Not one app with admin. The button in the customer app opens the seller app, or the page to get it.
   In any case: the logged-out `/seller` page needs a proper welcome with two big buttons, and "create an account" there must come back to `/seller`.
6. **Every screen fits the phone** (his photo, 25 Dec 2026, 19:57; he says he asked for this before): on the website, page "Saman" of a shop, the notifications box opens past the left edge and its first letters are cut off. Pin it to both edges on phones. In the header there "Zahi Bazaar" breaks into two lines. Then check every box, menu, form and table of the website and all three apps at 320, 360, 390 and 412 px, English and Urdu, small and large letters: nothing cut off, nothing past the edge. Make this an automatic check.
7. **Rider app "Zahi Rider"** (approved 25 Dec 2026, built in the same update as everything else): on the same Android base as admin and seller (one project, three apps, same key). On/off duty, ring for a new delivery, shop and customer address with map and call buttons, delivery code, cash in hand, today's work. Apply as a rider inside it (point 1). A permanent rider belongs to one city. Location only while on duty with an order. The customer app keeps no rider part.
8. **New version notice** (chosen 25 Dec 2026): every app says when a new version is out, one tap to get it.
9. **All order buttons for shops and riders in Roman Urdu** (chosen 25 Dec 2026).
10. **A message to the owner when the site is down** (chosen 25 Dec 2026). Must come from outside our own server, free.

11. **Notification switches in every app** (his words, 25 Dec 2026, 20:52): each person turns each kind of notification on or off, in the customer, seller, rider and admin app, so an unwanted ring can be stopped. The list inside the app keeps everything.
12. **Every category has its own On/Off switch** (his words, 25 Dec 2026, 20:55).

## Added on 25 Dec 2026 after points 1 to 12 were built (NOT built yet; same update, nothing goes live before)

13. **Reminder when an order is not accepted** (his correction, 21:38: one time for all is wrong, 15 minutes is only for food). Each category has its own time to accept, editable by the owner, with Off. Example times shown to him, not confirmed: food 15 min, water and grocery 1 hour, mobiles, electronics and clothes 1 day.
    After that the shop's phone rings again, then the owner is told. Closed hours do not count. Mixed order: the shortest time. Separate from the delivery time, which each shop sets itself.
14. **Daily summary at night** (offered 21:34, asked again 21:40, no clear yes yet): orders, sales, commission for the owner; the same for each shop.
15. **Only the admin adds categories** (his correction, 25 Dec 2026, 22:02: "Category sirf admin add kar sake only"). Already so: Categories, "+ Nayi category". Nothing to build; shops only choose from the list, no request form.

16. **"Other Products" (دیگر سامان) as the last category** for things that fit nowhere else (his words, 25 Dec 2026, 22:04). DONE in the code: seed 0015, order 900. He adds or renames the rest himself.

17. **Zahi Bazaar on the main address zahi.pk, the Tech website on tech.zahi.pk** (his words, 25 Dec 2026, 22:24 and 22:25). tech.zahi.pk works since 22:27 (Pages project `zahi-tech`, only added). Still to do, together with the go-live:
    zahi.pk and www to `zahi-bazaar-web-front`; bazaar.zahi.pk keeps working for the old apps and API calls, its pages lead to zahi.pk; old Tech pages (/products, /pricing, /downloads, /industries, /services, /updates, /about, /contact) lead to tech.zahi.pk;
    new address in all apps, links, receipts, QR, policy texts, CORS, sitemap; Tech page's canonical link to tech.zahi.pk; mail records (MX, TXT) stay untouched. Way back: zahi.pk CNAME to `zahi-tech.pages.dev`.

18. **Only zahi.pk, bazaar.zahi.pk must not run any more** (his words, 25 Dec 2026, 23:13). Browsers are already led to zahi.pk; all new apps (customer 1.6.0, admin 1.1.0, seller and rider 1.0.0, Windows 0.6.1) use zahi.pk only.
    Still open: once he says the new apps are installed, close bazaar.zahi.pk completely (also the API for the old apps).

## Next joint update (list opened 26 Dec 2026; nothing built yet, nothing goes live without his yes)

From Daraz, his yes on 26 Dec 2026, 01:21 ("Han g likh lo"):
- A. **Follow a shop**: the customer hears of its new items and offers; the shop sees its number of followers. With an On/Off switch.
- B. **"Is jaisi aur cheezein"**: similar items on the item page (same category and city first).
- C. **Price drop**: a message when the price of a wishlist item falls.

His choice from the second list, 26 Dec 2026, 01:27 ("1.2.3.5.6 7.8."). Each with its own On/Off switch:
- D. **Collect coupons**: a "Le lein" button; the best collected coupon is used in the cart by itself.
- E. **"Koi bhi 3 lein" deal**: made by the shop (or the owner for the Official Store); whoever makes it pays the discount.
- F. **Coming sales**: a flash sale is shown before it starts, with a countdown and "Yaad dila dein".
- G. **Large orders**: the customer asks for a rate for many pieces (wedding, school, office); the shop answers with a price.
- H. **"Asli" badge**: only for shops the owner has checked himself; he gives and takes it.
- I. **Coins**: collected and used as a discount. OPEN, his decision, never invent: what earns coins, what one coin is worth, limit per order, expiry, who pays (owner or shop). Stays off until set.
- J. **Bring a friend**: OPEN, his decision: the reward for each side, and after which event. Suggested: only after the friend's first delivered order. Stays off until set.

From Temu, his yes on 26 Dec 2026, 01:32 ("3.4.5 theek ha 1. 2 bh dal do"). His rule for all of these: every feature is built with its own On/Off switch, so he can switch one on later as an offer.
- K. **One trip for several shops**: a Zahi rider collects from all shops of the order, one delivery and one delivery fee. Needs the Zahi rider switch on. OPEN: the fee for a trip with several shops (his decision).
- L. **"Rs. X ka aur lein, delivery free"** bar in the cart, from the real free-delivery limit of the shop.
- M. **Money-back promise** shown on every item: not arrived, broken or not like the picture. The wording must match the return policy that is really in force.
- N. **Late order: something back by itself** (coupon or coins). Built, starts OFF. OPEN: how much, after what delay, who pays.
- O. **Price fell after buying: the difference back**. Built, starts OFF. OPEN: within how many days, as coupon or coins, who pays.
Never: fake discounts, fake "almost sold out", fake reviews, a forced spin wheel.

Not chosen: QR scanner in the app (4), online payment and instalments (9), live video (10).

From iShopping.pk, his yes on 26 Dec 2026, 01:35 ("ye dal to reletable item keliye or update start kro"): only in categories where it belongs (mobiles, electronics and so on), never on food or grocery:
- P. **Warranty** (company, shop or none, and months). Q. **PTA approved** on mobiles. R. **Used things apart** from new ones. S. **By brand and by price**. T. **Specification table**.

**The list A to T is final and being built since 26 Dec 2026, 01:35.** New ideas go to the update after it. Live only after pictures and his yes.

Later, not in this update (his choice, 25 Dec 2026): customer app notifications while it is closed (needs his free Firebase project).
Not wanted: photos in chat.

Small things found on the way (not asked for by him):

- Aasan settings says the support phone is also on the receipt; today it shows only at the bottom of the website.
- FIXED in the code, not live yet: on the orange website the names and prices of the Official Store's items on the home page were white on white.

## Google (SEO), asked 30 Dec 2026: built on branch `seo-zahi-bazaar`, NOT live

- Own Google title and text for the home page, every category, the policies, help and apps pages; the owner edits them in Settings, "Google par nazar aana (SEO)", with three On/Off switches.
- Old Zahi Tech pages on zahi.pk (/about, /products ...) answer "gone" (410) to browsers and Google. Files and programs still go to tech.zahi.pk. Needs the new `deploy/pages-front/_worker.js`; no switch in the admin for this one.
- TEST Dukaan and its items stay open but out of Google. Brand information (logo, Facebook, YouTube, TikTok) for Google.
- "A Product of Zahi Tech" is gone from the website and receipts. Terms, Privacy and the shop agreement too (his choice, 30 Dec 2026, seed 0029), with the new address zahibazaar@gmail.com. Still there: the Windows admin app and the Play Store listings.
- After going live: send the sitemap again in Search Console.

### Legal update (seeds 0029 and 0030): live with the owner's word "live kar do" of 30 Dec 2026, 19:07

- Seed 0030: Returns (wrong or broken goods must be exchanged or refunded), Complaints (district court, the separate consumer courts closed in 2025), Terms (buyer's rights, receipt, contact), and one same promise about deleted accounts on three pages. Shop agreement: Punjab Food Authority licence, receipt, tax number. Every shop signs the new agreement again.
- Deleting an account now also takes the name and number off the old orders; before, they stayed there although the policy promised otherwise.
- The receipt shows the shop's address (Punjab Consumer Protection Act 2005, section 19).
- All texts can be edited in the admin under policies. No page is marked as a draft any more.
