#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BACKUP_DIR="${BACKUP_DIR:-$ROOT/reports/backups}"
DB="${POSTGRES_DB:-kisannexus}"
USER="${POSTGRES_USER:-kisan}"

usage() {
  echo "Usage: $0 backup | restore <dump-file> [restore-db]" >&2
  exit 2
}

pg_exec() {
  docker compose -f "$ROOT/docker-compose.yml" exec -T postgres "$@"
}

case "${1:-}" in
  backup)
    mkdir -p "$BACKUP_DIR"
    ts="$(date -u +%Y%m%dT%H%M%SZ)"
    out="$BACKUP_DIR/${DB}-${ts}.dump"
    start="$(date +%s)"
    pg_exec pg_dump -U "$USER" -d "$DB" -Fc > "$out"
    end="$(date +%s)"
    echo "backup=$out"
    echo "backup_seconds=$((end - start))"
    ;;
  restore)
    dump="${2:-$(usage)}"
    restore_db="${3:-${DB}_restore_drill}"
    start="$(date +%s)"
    pg_exec psql -U "$USER" -d postgres -c "DROP DATABASE IF EXISTS $restore_db;" >/dev/null
    pg_exec psql -U "$USER" -d postgres -c "CREATE DATABASE $restore_db;" >/dev/null
    pg_exec pg_restore -U "$USER" -d "$restore_db" --clean --if-exists < "$dump"
    end="$(date +%s)"
    count="$(pg_exec psql -U "$USER" -d "$restore_db" -tAc "SELECT count(*) FROM information_schema.tables WHERE table_schema='public';")"
    echo "restore_db=$restore_db"
    echo "restore_tables=$count"
    echo "restore_seconds=$((end - start))"
    ;;
  *)
    usage
    ;;
esac
