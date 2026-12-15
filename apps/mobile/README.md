# Zahi Bazaar Android app (Flutter)

Package `pk.zahi.bazaar`. Customer app: city choice, search, product page with delivery options, local cart,
COD checkout with an idempotency key, login/register, orders with delivery confirmation codes, Urdu/English.

Build (Flutter stable 3.50+, Android SDK, JDK 17). GitHub Actions builds a debug APK on every push (download it from the
run's Artifacts). Gradle 9.5 / AGP 9.3.1 settings match `flutter create` for that Flutter version:

```
flutter pub get
flutter test
flutter build apk --release --dart-define=API_URL=https://api.bazaar.zahi.pk
flutter build appbundle --release --dart-define=API_URL=https://api.bazaar.zahi.pk
```

Release signing reads `android/key.properties` (never committed). The owner creates the upload keystore.
Launcher icon (adaptive, with safe zone), round icon, monochrome icon and the Android 12+ splash come from
`brand/` and are already in `android/app/src/main/res`. Changing them needs a new app build.
