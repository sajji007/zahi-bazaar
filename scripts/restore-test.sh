#!/usr/bin/env bash
# Restore test: decrypts a backup, checks its SHA-256, restores it into a NEW scratch database,
# runs integrity checks (row counts, balanced ledger, migrations present) and records the result.
#   DATABASE_URL     the live database (only used to record the result)
#   ADMIN_URL        server connection that may CREATE/DROP the scratch database (e.g. postgres://.../postgres)
#   BACKUP_FILE      encrypted dump made by backup.sh
#   BACKUP_KEY_FILE  passphrase file
set -euo pipefail
: "${DATABASE_URL:?}"; : "${ADMIN_URL:?}"; : "${BACKUP_FILE:?}"; : "${BACKUP_KEY_FILE:?}"
PGBIN="${PGBIN:-/usr/lib/postgresql/16/bin}"
SCRATCH="zb_restore_test_$(date +%s)"
q() { psql "$1" -v ON_ERROR_STOP=1 -qtAX -c "$2"; }
ID="$(q "$DATABASE_URL" "INSERT INTO backup_records (kind, status, location, encrypted) VALUES ('restore_test','running', '$BACKUP_FILE', true) RETURNING id" | head -1)"
cleanup() { q "$ADMIN_URL" "DROP DATABASE IF EXISTS $SCRATCH WITH (FORCE)" >/dev/null 2>&1 || true; }
fail() { q "$DATABASE_URL" "UPDATE backup_records SET status='failed', error=\$\$$1\$\$, finished_at=now() WHERE id='$ID'" || true; cleanup; echo "RESTORE TEST FAILED: $1" >&2; exit 1; }

(cd "$(dirname "$BACKUP_FILE")" && sha256sum -c "$(basename "$BACKUP_FILE").sha256" >/dev/null) || fail "checksum mismatch"
q "$ADMIN_URL" "CREATE DATABASE $SCRATCH" >/dev/null
SCRATCH_URL="${ADMIN_URL%/*}/$SCRATCH"
openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -pass "file:$BACKUP_KEY_FILE" -in "$BACKUP_FILE" \
  | "$PGBIN/pg_restore" --no-owner --no-privileges -d "$SCRATCH_URL" || fail "pg_restore failed"

LIVE_TABLES="$(q "$DATABASE_URL" "SELECT count(*) FROM information_schema.tables WHERE table_schema='public'")"
REST_TABLES="$(q "$SCRATCH_URL" "SELECT count(*) FROM information_schema.tables WHERE table_schema='public'")"
[ "$LIVE_TABLES" = "$REST_TABLES" ] || fail "table count differs (live $LIVE_TABLES, restored $REST_TABLES)"
for t in users sellers products orders seller_orders ledger_entries audit_logs config_versions; do
  n="$(q "$SCRATCH_URL" "SELECT count(*) FROM $t")" || fail "table $t missing"
  echo "  $t: $n rows"
done
BAL="$(q "$SCRATCH_URL" "SELECT coalesce(sum(debit),0) = coalesce(sum(credit),0) FROM ledger_entries")"
[ "$BAL" = "t" ] || fail "restored ledger is not balanced"
MIG="$(q "$SCRATCH_URL" "SELECT count(*) FROM zb_schema_migrations")"
[ "$MIG" -ge 1 ] || fail "migration history missing"
q "$DATABASE_URL" "UPDATE backup_records SET status='succeeded', integrity_verified=true, finished_at=now() WHERE id='$ID'
                   ; UPDATE backup_records SET integrity_verified=true WHERE location LIKE '$BACKUP_FILE%' AND kind <> 'restore_test'" >/dev/null
cleanup
echo "RESTORE TEST PASSED ($REST_TABLES tables, ledger balanced, $MIG migrations)"
