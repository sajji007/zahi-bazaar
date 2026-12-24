#!/usr/bin/env bash
# Every Zahi Bazaar APK is signed with ONE key, so that a new version installs over the old one. An app signed with another key
# can only be installed after removing the old one, so without the right key nothing is given out.
#   app-key.sh on            puts the key from the secret APP_SIGNING_KEY ("zbkey1:<password>:<base64 of the .p12>") in place
#   app-key.sh on|off android <folder>   the same for another Android project than the Flutter app
#   app-key.sh off           removes it again
#   app-key.sh check <apk>…  stops when an APK is not signed with that key
set -euo pipefail
cd "$(dirname "$0")/../../apps/mobile"
want=$(tr -d '[:space:]' < signing-fingerprint.txt); p12="${RUNNER_TEMP:?}/app.p12"
signer() { ls -d "$ANDROID_HOME"/build-tools/*/apksigner | sort -V | tail -1; }
# every signer of the APK, once each; the words before "certificate" differ between versions of the Android tools
props=android/key.properties; if [ "${2:-}" = android ]; then props="../../$3/key.properties"; fi
print() { "$(signer)" verify --print-certs "$1" | sed -n 's/^.*[Ss]igner.* certificate SHA-256 digest: *\([0-9a-f]\{64\}\).*$/\1/p' | sort -u; }
case "$1" in
  on)
    [ -n "${APP_SIGNING_KEY:-}" ] || { echo "::error::The secret APP_SIGNING_KEY is missing. No app was built, because it could not be installed as an update."; exit 1; }
    v=$(printf %s "$APP_SIGNING_KEY" | tr -d '[:space:]'); IFS=: read -r kind pw b64 <<< "$v"
    [ "$kind" = zbkey1 ] && [ -n "$b64" ] || { echo "::error::APP_SIGNING_KEY is not complete. Paste the whole text of the key file."; exit 1; }
    echo "::add-mask::$pw"; (umask 077; printf %s "$b64" | base64 -d > "$p12" || true; printf %s "$pw" > "$p12.pw")
    have=$(keytool -list -v -keystore "$p12" -storepass:file "$p12.pw" 2>/dev/null | sed -n 's/.*SHA256: //p' | head -1 | tr -d ':' | tr A-Z a-z || true); rm -f "$p12.pw"
    [ "$have" = "$want" ] || { echo "::error::This is not the Zahi Bazaar app key."; rm -f "$p12"; exit 1; }
    (umask 077; printf 'storeFile=%s\nstorePassword=%s\nkeyAlias=zahi-bazaar\nkeyPassword=%s\n' "$p12" "$pw" "$pw" > "$props")
    echo "APP KEY: the right one is in place" ;;
  off) rm -f "$props" "$p12" "$p12.pw" ;;
  check) shift; for a in "$@"; do got=$(print "$a"); [ "$got" = "$want" ] || { echo "::error::$(basename "$a") is not signed with the Zahi Bazaar app key (found: ${got:-nothing})"; "$(signer)" verify --print-certs "$a" | grep -i "sha-256" || true; exit 1; }; echo "SIGNATURE OK: $(basename "$a")"; done ;;
esac
