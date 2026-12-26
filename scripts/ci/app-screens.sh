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
# the browser coming back from "Continue with Google": the app that is already open comes to the front (no second copy), and a code nobody asked for changes nothing
adb shell am force-stop pk.zahi.bazaar; adb shell monkey -p pk.zahi.bazaar -c android.intent.category.LAUNCHER 1; sleep 8; before=$(adb shell pidof pk.zahi.bazaar)
adb shell input keyevent KEYCODE_HOME; sleep 2
adb shell am start -a android.intent.action.VIEW -c android.intent.category.BROWSABLE -d "zahibazaar://login?code=abcdefghijklmnopqrstuvwxyz123456"; sleep 5
top=$(adb shell dumpsys activity activities | grep -m1 -E "topResumedActivity|mResumedActivity"); copies=$(adb shell dumpsys activity activities | grep -cE "^ *\* Hist .*pk.zahi.bazaar/.MainActivity")
echo "top: $top, copies: $copies"; adb exec-out screencap -p > shots/00b-after-browser.png
echo "$top" | grep -q "pk.zahi.bazaar/.MainActivity" && [ "$copies" = 1 ] && [ "$before" = "$(adb shell pidof pk.zahi.bazaar)" ] || { echo "::error::The app does not come back from the browser as it should"; exit 1; }
echo "BROWSER RETURN PASSED"
adb uninstall pk.zahi.bazaar
flutter pub get
flutter drive --driver=test_driver/integration_test.dart --target=integration_test/app_test.dart -d emulator-5554
