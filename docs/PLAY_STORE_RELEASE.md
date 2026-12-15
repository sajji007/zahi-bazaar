# Play Store release (Android app)

The app and the website use the same server (`https://bazaar.zahi.pk`, which also carries the API under `/v1`), so products, prices, shops,
banners, cities and settings changed in the Super Admin panel show in both at once, with no app update.
Only new screens or app features need a new Play Store version.

## One time
1. Play Console: create the app "Zahi Bazaar", package `pk.zahi.bazaar`, turn on Play App Signing (default).
2. GitHub → Actions → **Android upload key (one time)** → Run workflow, type `MAKE-KEY`.
   Download the artifact, keep two safe copies, add the 4 secrets from `INSTRUCTIONS.txt`, delete the artifact.
   Every later update must be signed with this same upload key.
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
A file whose name says `NOT-FOR-PLAY` was built without the upload key and must not be uploaded.
