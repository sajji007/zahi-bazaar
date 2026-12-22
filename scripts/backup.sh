#!/usr/bin/env bash
# Zahi Bazaar encrypted database backup (3-2-1: primary DB + local encrypted copy + off-site copy).
#   DATABASE_URL            database to back up
#   BACKUP_DIR              local backup folder (copy 2)
#   BACKUP_KEY_FILE         file holding the encryption passphrase (kept OUTSIDE the database and repo)
#   OFFSITE_DIR             optional second folder / mounted off-site storage (copy 3). R2/S3 upload needs owner credentials.
#   KIND                    database_daily (default) | database_weekly_full
# Every run is recorded in backup_records with size, SHA-256 and result.
set -euo pipefail
: "${DATABASE_URL:?DATABASE_URL is required}"
: "${BACKUP_DIR:?BACKUP_DIR is required}"
: "${BACKUP_KEY_FILE:?BACKUP_KEY_FILE is required}"
KIND="${KIND:-database_daily}"
PGBIN="${PGBIN:-/usr/lib/postgresql/16/bin}"
mkdir -p "$BACKUP_DIR"; chmod 700 "$BACKUP_DIR"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
FILE="$BACKUP_DIR/zahi-bazaar-$KIND-$STAMP.dump.enc"
q() { psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -qtAX -c "$1"; }
# how long daily copies are kept: Settings Center → "Keep daily backups (days)", unless given here
RETENTION_DAYS="${RETENTION_DAYS:-$(q "SELECT value FROM platform_settings WHERE key = 'backup.daily_retention_days'")}"
[[ "$RETENTION_DAYS" =~ ^[0-9]+$ ]] || RETENTION_DAYS=30

ID="$(q "INSERT INTO backup_records (kind, status, encrypted, retention_until) VALUES ('$KIND','running', true, now() + interval '$RETENTION_DAYS days') RETURNING id" | head -1)"
fail() { q "UPDATE backup_records SET status='failed', error=\$\$$1\$\$, finished_at=now() WHERE id='$ID'" || true; echo "backup failed: $1" >&2; exit 1; }
trap 'fail "unexpected error on line $LINENO"' ERR

"$PGBIN/pg_dump" --format=custom --no-owner --no-privileges "$DATABASE_URL" \
  | openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -salt -pass "file:$BACKUP_KEY_FILE" -out "$FILE"
SIZE="$(stat -c %s "$FILE")"
SHA="$(sha256sum "$FILE" | cut -d' ' -f1)"
echo "$SHA  $(basename "$FILE")" > "$FILE.sha256"
[ "$SIZE" -gt 1024 ] || fail "backup file is suspiciously small ($SIZE bytes)"
LOCATION="$FILE"
if [ -n "${OFFSITE_DIR:-}" ]; then
  mkdir -p "$OFFSITE_DIR"; cp "$FILE" "$FILE.sha256" "$OFFSITE_DIR/"
  (cd "$OFFSITE_DIR" && sha256sum -c "$(basename "$FILE").sha256" >/dev/null) || fail "off-site copy checksum mismatch"
  LOCATION="$FILE;$OFFSITE_DIR/$(basename "$FILE")"
fi
trap - ERR
q "UPDATE backup_records SET status='succeeded', location='$LOCATION', byte_size=$SIZE, sha256='$SHA', finished_at=now() WHERE id='$ID'"
# local retention: remove encrypted dumps older than the retention window
find "$BACKUP_DIR" -name 'zahi-bazaar-*.dump.enc*' -mtime +"$RETENTION_DAYS" -delete
echo "$FILE"
