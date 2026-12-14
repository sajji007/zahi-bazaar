#!/usr/bin/env bash
# Local PostgreSQL 16 for development and tests (no Docker needed).
set -euo pipefail
PGBIN="${PGBIN:-/usr/lib/postgresql/16/bin}"
DIR="$(cd "$(dirname "$0")/.." && pwd)/.dev-db"
PORT="${ZB_DB_PORT:-54329}"
# PostgreSQL refuses to run as root; run its tools as the postgres user in that case.
run() { if [ "$(id -u)" = "0" ]; then runuser -u postgres -- "$@"; else "$@"; fi; }
case "${1:-start}" in
  start)
    if [ ! -d "$DIR/data" ]; then
      mkdir -p "$DIR"; [ "$(id -u)" = "0" ] && chown postgres "$DIR"
      run "$PGBIN/initdb" -D "$DIR/data" -U zahi --auth=trust -E UTF8 --locale=C.UTF-8 >/dev/null
    fi
    if ! run "$PGBIN/pg_ctl" -D "$DIR/data" status >/dev/null 2>&1; then
      run "$PGBIN/pg_ctl" -D "$DIR/data" -l "$DIR/pg.log" -o "-p $PORT -k $DIR -c listen_addresses=127.0.0.1 -c max_connections=200" -w start >/dev/null
    fi
    echo "postgres://zahi@127.0.0.1:$PORT/postgres"
    ;;
  stop) run "$PGBIN/pg_ctl" -D "$DIR/data" -m fast stop ;;
  *) echo "usage: dev-db.sh start|stop"; exit 1 ;;
esac
