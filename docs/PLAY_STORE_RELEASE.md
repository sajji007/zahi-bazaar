# Play Store release (Android app)

The app and the website use the same server (`https://bazaar.zahi.pk`, which also carries the API under `/v1`), so products, prices, shops,
banners, cities and settings changed in the Super Admin panel show in both at once, with no app update.
Only new screens or app features need a new Play Store version.

## One time
1. Play Console: create the app "Zahi Bazaar", package `pk.zahi.bazaar`. At "App signing" choose **use an existing key** and give the app key, not a new Google one:
   only then do phones that already have the APK update from Play Store without removing it.
2. The app key was made on 2026-12-24. The owner keeps the key file (two safe copies); GitHub has it as the secret `APP_SIGNING_KEY` (the whole text of the file).
   Its fingerprint is in `apps/mobile/signing-fingerprint.txt`; every build is checked against it. **Never make a new key for this app.**
3. Store listing needs: short + full description, icon 512×512, feature graphic 1024×500, phone screenshots,
   privacy policy link (`https://bazaar.zahi.pk/legal/privacy`; its text is still a draft template, edit it in the
   Super Admin panel before submitting), data safety form, content rating.
4. Personal developer accounts must run a closed test with at least 12 testers for 14 days before production.

## Every release
1. GitHub → Actions → **Android release (Play Store)** → Run workflow:
   `version_name` (e.g. 1.0.1) and `version_code` (one higher than the last upload).
2. Download the artifact: `...-play.aab` goes to Play Console → Release → Create new release
   (closed testing first, then production), with a short "what's new" note.
3. Google reviews it (usually hours, sometimes a few days); phones then update from Play Store.
Without the right key no build is made at all.
