# Known Limitations

> 2026-12-26: the agreement and policy texts were written for this marketplace, not by a lawyer; a signature on the phone proves the login, name, time and exact words, not the identity itself (that is the identity card). The system keeps the tax
> numbers and makes the monthly list; it does not withhold or pay tax. "Price fell" watches the shop's own price of the same item. Specifications and brands are typed by the shops and only as right as they write them.
> Free plans: 100,000 server requests a day (about 2,500 visits by our count of 40 requests each), 500 MB database, 5 GB of data a month from it. When the daily requests are used up the site stops until the next day.

> 2026-12-24: the admin app asks for news about once a minute; when the phone sleeps deeply this can take up to about 10 minutes, longer on phones that stop apps to save battery (allow the app in the battery settings).
> A mohalla is chosen by location only after the owner has placed it on the map. The nearest open town counts within 40 km, a mohalla within 3 km, as a straight line.

> 2026-12-23: a block stops an account, not a person: the same person can open another account with another number or email. "Took / refused" counts only parcels marked with a reason by the shop or rider.
> The Android app shows the new shop pages and the Official Store; the shop's own work (orders, banner) is done on the website.

Date: 2026-12-23. The full list with every requirement is in FEATURE_GAP_ANALYSIS.md.

**Where things run**
- `main` is live on bazaar.zahi.pk since 2026-12-22.
- The Android app was tried on an emulator, never yet on a real phone. The .aab from CI is not signed for Play until the upload key exists.
- The Windows admin app is not signed, so Windows shows a warning.

**Outside services that are not connected**
- SMS and phone codes, e-mail, online payment, courier companies' systems. A forgotten password is handled by staff on WhatsApp.

- Notifications on a closed phone work through the browser (Chrome, Firefox, Edge; on iPhone only after adding the site to the Home Screen). The Android app itself
  shows them only while open: that needs a free Firebase project. Delivery to a real phone was not tried yet.

**Shop and orders**
- Chat is text only, no photos. Zahi Bazaar staff cannot read conversations; a complaint goes through Help.
- A return gives the money back; swapping for another item is not built. The app cannot attach photos to a return (the website can).
- Courier steps and the parcel coming back are written by hand; courier cash is checked per company, not per parcel.
- Sponsored products, product videos and franchise are not built; their switches refuse to turn on.
- Settings for one shop or one category work at checkout and in admin, not in every product list.
- Search forgives small mistakes and common Roman Urdu words; it does not know every spelling.
- A monthly shop fee is charged by a click, not by itself.

**Admin**
- Choosing many rows at once exists only for banners (and the product file). The homepage "layout" value has no effect.
- Shop and admin screens are Roman Urdu with English; customer pages and the app are in English and Urdu.

**Running it**
- The daily backup to the owner's PC runs only while the Windows app is open. It copies table by table, so an order placed during the copy may be half in it.
  After restoring on a PC, staff set up the authenticator again and shops' bank details cannot be read there.
- Photos are kept in the database (300 MB in total) until R2 is switched on.
- Nobody is alerted from outside when the site is down.
- The free plan allows 10 ms of computing per request; new passwords use 10,000 rounds there instead of 100,000.
- Policy texts were not read by a lawyer; tax starts at 0%.

- The message "Website nahi khul rahi" comes from the owner's own admin app on his phone: it needs the app logged in with the ring on and the phone's internet working. There is no outside watcher.
- The seller and rider apps ring through a quiet running notice, like the admin app; a phone that stops apps to save battery can delay the ring.
