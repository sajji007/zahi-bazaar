#!/usr/bin/env bash
# CI only, inside an Android emulator: 1) starts the release app and checks that it stays open, 2) uses the app with the demo shops.
set -uo pipefail
APK=$1
cd "$(dirname "$0")/../../apps/mobile"
mkdir -p shots
adb install -r "$APK"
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
