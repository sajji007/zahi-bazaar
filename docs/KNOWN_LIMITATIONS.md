# Known Limitations

Date: 2026-12-22. The full list with every requirement is in FEATURE_GAP_ANALYSIS.md.

**Where things run**
- The live site runs the older `main`. The work on `pilot-v1` is **not live**.
- The Android app was tried on an emulator, never yet on a real phone. The .aab from CI is not signed for Play until the upload key exists.
- The Windows admin app is not signed, so Windows shows a warning.

**Outside services that are not connected**
- SMS and phone codes, e-mail, push messages to a closed phone, online payment, courier companies' systems. A forgotten password is handled by staff on WhatsApp.

**Shop and orders**
- A return gives the money back; swapping for another item is not built. The app cannot attach photos to a return (the website can).
- Courier steps and the parcel coming back are written by hand; courier cash is checked per company, not per parcel.
- Referral, loyalty, sponsored products, product videos and franchise are not built; their switches refuse to turn on.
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
