#!/usr/bin/env bash
# CI only, inside an Android emulator: 1) the release admin app goes over the version before it and opens the real site,
# 2) the same app, built for a pretend server, is used: ring for an order, tap, file, print, no internet, log-out.
set -uo pipefail
REL=$1; TRY=$2; PREV=${3:-}; P=pk.zahi.bazaar.admin; cd "$(dirname "$0")/../../apps/admin-android"; rm -rf shots; mkdir -p shots; LOG=$PWD/shots/server.txt; : > "$LOG"
bad() { echo "::error::$1"; adb exec-out screencap -p > shots/99-problem.png; adb logcat -d -t 400 | grep -E "AndroidRuntime|WatchService|chromium" | tail -40; exit 1; }
shot() { adb exec-out screencap -p > "shots/$1.png"; }
until_log() { for _ in $(seq 1 "${2:-60}"); do grep -q "$1" "$LOG" && { echo "OK: $1"; return 0; }; sleep 1; done; cat "$LOG"; bad "never happened: $1"; }
alive() { adb shell pidof $P > /dev/null || bad "the app closed by itself"; adb logcat -d | grep -A12 "FATAL EXCEPTION" | grep -q "$P" && bad "the app crashed"; return 0; }
open() { adb shell am start -W -n $P/.MainActivity --es link "'$1'" > /dev/null; }
adb logcat -c
if [ -f "$PREV" ]; then adb install "$PREV" && first=$(adb shell dumpsys package $P | grep -m1 firstInstallTime | tr -d '\r'); adb install -r "$REL" || bad "The new version does not install over the old one"
  [ "$first" = "$(adb shell dumpsys package $P | grep -m1 firstInstallTime | tr -d '\r')" ] || bad "It was installed new, not updated"; echo "UPDATE TEST PASSED"; else adb install -r "$REL" || bad "does not install"; echo "UPDATE TEST SKIPPED: this is the first version"; fi
adb shell am start -W -n $P/.MainActivity; sleep 25; alive; shot 01-real-site
# the trial build has the same name and key and a pretend server; over the release it is an update as well
python3 ../../scripts/ci/admin-fake.py "$LOG" & FAKE=$!; trap 'kill $FAKE 2>/dev/null' EXIT; sleep 1
adb install -r "$TRY" || bad "the second build does not install over the first"; adb shell pm grant $P android.permission.POST_NOTIFICATIONS; adb shell dumpsys deviceidle whitelist +$P > /dev/null
adb shell am start -W -n $P/.MainActivity; until_log "PAGE open /admin$"; until_log "KEY GIVEN Bearer tok"; until_log "ASKED FOR NEWS"; alive; shot 02-app
adb shell input keyevent HOME; sleep 2; touch "$LOG.order"
for _ in $(seq 1 40); do adb shell dumpsys notification --noredact | grep -q "Naya order ZB-TEST" && break; sleep 1; done
adb shell dumpsys notification --noredact | grep -q "Naya order ZB-TEST" || bad "no notification for the order"; adb shell dumpsys notification --noredact | grep "ZB-TEST" -B30 | grep -q "naye_orders" && echo "OK: rang on the orders channel"
adb shell cmd statusbar expand-notifications; sleep 2; shot 03-ring
adb shell uiautomator dump /sdcard/u.xml > /dev/null; xy=$(adb shell cat /sdcard/u.xml | tr '>' '\n' | grep "ZB-TEST" | sed -n 's/.*bounds="\[\([0-9]*\),\([0-9]*\)\]\[\([0-9]*\),\([0-9]*\)\]".*/\1 \2 \3 \4/p' | head -1)
[ -n "$xy" ] || bad "the notification is not on the screen"; read -r a b c d <<< "$xy"; adb shell input tap $(((a+c)/2)) $(((b+d)/2)); until_log "PAGE open /admin/store?tab=orders" 30; sleep 2; shot 04-after-tap
open /admin/file; until_log "PAGE open /admin/file"; sleep 6; adb shell ls /sdcard/Download | grep -q hisab-test.csv && echo "OK: file saved" || bad "the file was not saved"
open /admin/print; until_log "PAGE open /admin/print"; sleep 8; shot 05-print; adb shell dumpsys activity activities | grep -q "PrintActivity" && echo "OK: print page" || bad "printing did not open"; adb shell input keyevent BACK; sleep 2
# a phone that starts again asks for news without the app being opened
adb shell am force-stop $P; n=$(grep -c "ASKED FOR NEWS" "$LOG"); adb shell am start -W -n $P/.MainActivity > /dev/null; sleep 12; [ "$(grep -c "ASKED FOR NEWS" "$LOG")" -gt "$n" ] && echo "OK: asks again after a restart" || bad "does not ask after a restart"
kill $FAKE; sleep 1; open /admin/nonet; sleep 5; shot 06-no-internet; python3 ../../scripts/ci/admin-fake.py "$LOG" & FAKE=$!
until_log "PAGE open /admin/nonet" 40; alive
open /admin/out; until_log "KEY ENDED True" 30; until_log "PAGE open /admin/login" 20; sleep 14; n=$(grep -c "ASKED FOR NEWS" "$LOG"); sleep 14; [ "$(grep -c "ASKED FOR NEWS" "$LOG")" = "$n" ] && echo "OK: silent after log-out" || bad "still asks after log-out"
alive; echo "ADMIN APP TEST PASSED"
