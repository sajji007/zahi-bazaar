#!/usr/bin/env bash
# Runs before a deploy touches the live database:
#   1. takes a backup of the live data and encrypts it so that only the owner's private key opens it,
#   2. restores that backup into a throwaway Postgres on this machine (a backup counts only when it was opened again),
#   3. runs the new migrations on that copy and compares the important numbers before and after.
# It only READS the live database. Any problem stops the deploy. Prints counts, never names, numbers or addresses.
#   LIVE_URL    the live database            ADMIN_URL   the throwaway server (…/postgres)
#   PUBLIC_KEY  owner's public key (pem)     OUT_DIR     where the two encrypted files go
set -euo pipefail
: "${LIVE_URL:?}"; : "${ADMIN_URL:?}"; : "${PUBLIC_KEY:?}"; : "${OUT_DIR:?}"
PGBIN="${PGBIN:-/usr/lib/postgresql/17/bin}"; umask 077; mkdir -p "$OUT_DIR"; TMP=$(mktemp -d); trap 'rm -rf "$TMP"' EXIT
q() { "$PGBIN/psql" "$1" -v ON_ERROR_STOP=1 -qtAX -c "$2"; }
STAMP=$(date -u +%Y%m%dT%H%M%SZ); F="$OUT_DIR/zahi-bazaar-live-$STAMP.dump.enc"
openssl rand -base64 48 > "$TMP/pass"
"$PGBIN/pg_dump" --format=custom --schema=public --no-owner --no-privileges "$LIVE_URL" | openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -salt -pass "file:$TMP/pass" -out "$F"
openssl pkeyutl -encrypt -pubin -inkey "$PUBLIC_KEY" -pkeyopt rsa_padding_mode:oaep -pkeyopt rsa_oaep_md:sha256 -in "$TMP/pass" -out "$F.key"
(cd "$OUT_DIR" && sha256sum "$(basename "$F")" "$(basename "$F").key" > "$(basename "$F").sha256")
[ "$(stat -c %s "$F")" -gt 1024 ] || { echo "The backup is suspiciously small"; exit 1; }
echo "Backup: $(stat -c %s "$F") bytes, encrypted"

DB="zb_rehearsal_$(date +%s)"; COPY="${ADMIN_URL%/*}/$DB"; q "$ADMIN_URL" "CREATE DATABASE $DB" >/dev/null
trap 'rm -rf "$TMP"; q "$ADMIN_URL" "DROP DATABASE IF EXISTS $DB WITH (FORCE)" >/dev/null 2>&1 || true' EXIT
# the two extensions live in the same schemas as on the live server
q "$COPY" "DROP SCHEMA public CASCADE" >/dev/null 2>&1
q "$LIVE_URL" "SELECT nspname || ' ' || extname FROM pg_extension e JOIN pg_namespace n ON n.oid = extnamespace WHERE extname IN ('citext','pgcrypto')" > "$TMP/ext"
q "$COPY" "CREATE SCHEMA public" >/dev/null
while read -r s e; do q "$COPY" "CREATE SCHEMA IF NOT EXISTS \"$s\"; CREATE EXTENSION \"$e\" SCHEMA \"$s\"" >/dev/null 2>&1; done < "$TMP/ext"
q "$ADMIN_URL" "ALTER DATABASE $DB SET search_path = \"\$user\", public, extensions" >/dev/null
openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -pass "file:$TMP/pass" -in "$F" > "$TMP/dump"
"$PGBIN/pg_restore" -l "$TMP/dump" | grep -vE ' SCHEMA - public | COMMENT - (SCHEMA|EXTENSION) ' > "$TMP/list"
"$PGBIN/pg_restore" --exit-on-error --no-owner --no-privileges -L "$TMP/list" -d "$COPY" "$TMP/dump"

count() { q "$1" "SELECT string_agg(t || '=' || n, E'\n' ORDER BY t) FROM (
  SELECT 'users' t, count(*)::text n FROM users UNION ALL SELECT 'sellers', count(*)::text FROM sellers UNION ALL SELECT 'stores', count(*)::text FROM stores
  UNION ALL SELECT 'products', count(*)::text FROM products UNION ALL SELECT 'variants', count(*)::text FROM product_variants UNION ALL SELECT 'orders', count(*)::text || '/' || coalesce(sum(grand_total), 0) FROM orders
  UNION ALL SELECT 'seller_orders', count(*)::text || '/' || coalesce(string_agg(status, ',' ORDER BY id::text), '-') FROM seller_orders UNION ALL SELECT 'order_items', count(*)::text || '/' || coalesce(sum(line_total), 0) FROM order_items
  UNION ALL SELECT 'stock', coalesce(sum(on_hand), 0)::text || '/' || coalesce(sum(reserved), 0) FROM inventory UNION ALL SELECT 'ledger', count(*)::text || '/' || coalesce(sum(debit), 0) || '/' || coalesce(sum(credit), 0) FROM ledger_entries
  UNION ALL SELECT 'addresses', count(*)::text FROM addresses UNION ALL SELECT 'photos', count(*)::text FROM media_assets UNION ALL SELECT 'staff', count(*)::text FROM user_roles WHERE role_code NOT IN ('customer','rider') AND seller_id IS NULL) x"; }
count "$LIVE_URL" > "$TMP/live"; count "$COPY" > "$TMP/restored"
diff "$TMP/live" "$TMP/restored" || { echo "RESTORE TEST FAILED: the restored copy differs from the live data (or someone ordered in this minute; run again)"; exit 1; }
echo "RESTORE TEST PASSED ($(q "$COPY" "SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public'") tables)"; cat "$TMP/restored"
DATABASE_URL="$COPY" pnpm --silent --filter ./apps/api migrate
count "$COPY" > "$TMP/after"
diff "$TMP/restored" "$TMP/after" || { echo "UPGRADE REHEARSAL FAILED: the numbers changed"; exit 1; }
[ "$(q "$COPY" "SELECT coalesce(sum(debit),0) = coalesce(sum(credit),0) FROM ledger_entries")" = t ] || { echo "UPGRADE REHEARSAL FAILED: ledger not balanced"; exit 1; }
echo "UPGRADE REHEARSAL PASSED: the same numbers before and after"
echo "Open orders: $(q "$COPY" "SELECT count(*) FROM seller_orders WHERE status NOT IN ('delivered','completed','cancelled','returned')"); staff logins with email: $(q "$COPY" "SELECT count(DISTINCT u.id) FROM users u JOIN user_roles r ON r.user_id = u.id WHERE r.role_code = 'super_admin' AND u.email IS NOT NULL")"
# The start from zero is tried on the copy too, so that a table or link nobody thought of shows up here and not on the live site.
DATABASE_URL="$COPY" MODE=run CONFIRM="START FROM ZERO" SETUP_HASH=$(printf rehearsal | sha256sum | cut -d' ' -f1) pnpm --silent --filter ./apps/api fresh-start | sed 's/^/  copy: /'
echo "FRESH START REHEARSAL PASSED (on the copy only)"
