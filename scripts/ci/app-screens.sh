#!/usr/bin/env bash
# CI only, inside an Android emulator: 1) starts the release app and checks that it stays open, 2) uses the app with the demo shops.
set -uo pipefail
APK=$1
cd "$(dirname "$0")/../../apps/mobile"
mkdir -p shots
PREV=${2:-}
if [ -f "$PREV" ]; then
  # an update the way a person gets it: the old version is on the phone, the new one goes over it
  adb install "$PREV" && adb shell am start -W -n pk.zahi.bazaar/.MainActivity && sleep 8 && adb shell am force-stop pk.zahi.bazaar
  first=$(adb shell dumpsys package pk.zahi.bazaar | grep -m1 firstInstallTime | tr -d '\r')
  adb install -r "$APK" || { echo "::error::The new version does not install over the old one"; exit 1; }
  [ "$first" = "$(adb shell dumpsys package pk.zahi.bazaar | grep -m1 firstInstallTime | tr -d '\r')" ] || { echo "::error::It was installed new, not updated"; exit 1; }
  echo "UPDATE TEST PASSED: installed over the version before"
else adb install -r "$APK"; echo "UPDATE TEST SKIPPED: no earlier version with this key"; fi
adb logcat -c
adb shell am start -W -n pk.zahi.bazaar/.MainActivity
sleep 20
adb exec-out screencap -p > shots/00-release-app.png
adb logcat -d -t 3000 | grep -E "FATAL EXCEPTION|E/flutter|AndroidRuntime: " | head -40 | tee shots/release-errors.txt
adb shell pidof pk.zahi.bazaar || { echo "::error::The release app closed by itself"; exit 1; }
if grep -q "FATAL EXCEPTION" shots/release-errors.txt; then echo "::error::The release app crashed"; exit 1; fi
adb uninstall pk.zahi.bazaar
flutter pub get
flutter drive --driver=test_driver/integration_test.dart --target=integration_test/app_test.dart -d emulator-5554
