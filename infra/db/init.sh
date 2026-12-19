#!/bin/sh
# Carga el esquema en el Postgres local la primera vez que se crea el volumen.
# Orden: db/local/*.sql (simula Supabase), db/migrations/*.sql, datos/seed.sql y los demás datos/*.sql, que se
# apoyan en el seed. Con DATOS_DEMO=1, también datos/demo/*.sql (obra en marcha).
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
# El seed va primero: los demás archivos usan su empresa (en orden alfabético, casa-fzk.sql iría antes y falla).
correr /datos/seed.sql
for f in /datos/*.sql; do
  [ "$f" = /datos/seed.sql ] || correr "$f"
done
if [ "${DATOS_DEMO:-}" = "1" ]; then
  correr /datos/demo/*.sql
fi
