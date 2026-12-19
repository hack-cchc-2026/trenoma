#!/bin/sh
# Carga el esquema en el Postgres local la primera vez que se crea el volumen.
# Orden: db/local/*.sql (simula Supabase), db/migrations/*.sql, datos/*.sql (seed).
# Para recargar desde cero: docker compose -f infra/docker-compose.yml --profile local down -v
set -eu

correr() {
  for f in "$@"; do
    [ -f "$f" ] || continue
    echo "init: $f"
    psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -f "$f"
  done
}

correr /db/local/*.sql
correr /db/migrations/*.sql
correr /datos/*.sql
