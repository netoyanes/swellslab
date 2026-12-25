#!/usr/bin/env bash
# Levanta un Postgres local desechable con todas las migraciones. Uso: scripts/bd-pruebas.sh  (imprime PRUEBAS_DB_URL)
set -euo pipefail
RAIZ="$(cd "$(dirname "$0")/.." && pwd)"
PGBIN="${PGBIN:-$(ls -d /usr/lib/postgresql/*/bin | sort -V | tail -1)}"
DIR="${PRUEBAS_PGDATA:-/tmp/swells-pruebas-pg}"; PUERTO="${PRUEBAS_PUERTO:-54329}"
como() { if [ "$(id -u)" = 0 ]; then su postgres -s /bin/bash -c "$*"; else bash -c "$*"; fi; }
como "$PGBIN/pg_ctl -D $DIR stop -m immediate" >/dev/null 2>&1 || true
rm -rf "$DIR"; mkdir -p "$DIR"; [ "$(id -u)" = 0 ] && chown postgres "$DIR"
como "$PGBIN/initdb -D $DIR -A trust -U postgres" >/dev/null
como "$PGBIN/pg_ctl -D $DIR -o '-p $PUERTO -c listen_addresses=127.0.0.1 -c unix_socket_directories=$DIR' -l $DIR/log -w start" >/dev/null
URL="postgres://postgres@127.0.0.1:$PUERTO/pruebas"
psql -q "postgres://postgres@127.0.0.1:$PUERTO/postgres" -c "create database pruebas"
psql -q -v ON_ERROR_STOP=1 "$URL" -f "$RAIZ/supabase/pruebas/00_supabase_simulado.sql" >/dev/null
for f in "$RAIZ"/supabase/migrations/*.sql; do
  # Las extensiones propias de Supabase ya están simuladas arriba.
  sed -E '/create extension if not exists (pg_net|pg_cron|supabase_vault)/d' "$f" | psql -q -v ON_ERROR_STOP=1 "$URL" >/dev/null 2>"$DIR/err" || { echo "Falló $f" >&2; cat "$DIR/err" >&2; exit 1; }
done
echo "$URL"
