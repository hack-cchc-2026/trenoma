#!/bin/sh
# Carga el esquema, el seed y corre las pruebas en una base Postgres.
#   DATABASE_URL=postgresql://… sh db/aplicar.sh            # Supabase real
#   DATABASE_URL=postgresql://… sh db/aplicar.sh --local    # Postgres sin Supabase
# Sin --local no carga db/local/ (eso simula Supabase y no debe correr allá).
# Las pruebas deshacen todo lo que hacen: no dejan datos.
# Ojo: las migraciones son para una base vacía. Para recargar, borra el esquema antes.
set -eu

: "${DATABASE_URL:?Falta DATABASE_URL (Supabase: Project Settings > Database > Connection string)}"
cd "$(dirname "$0")/.."

correr() {
  for f in "$@"; do
    [ -f "$f" ] || continue
    echo "→ $f"
    psql "$DATABASE_URL" -q -v ON_ERROR_STOP=1 -f "$f"
  done
}

if [ "${1:-}" = "--local" ]; then
  correr db/local/*.sql
fi
correr db/migrations/*.sql
# El seed va primero: los demás archivos usan su empresa.
correr datos/seed.sql
for f in datos/*.sql; do
  [ "$f" = datos/seed.sql ] || correr "$f"
done

echo "→ pruebas"
fallas=0
for f in db/pruebas/*.sql; do
  if salida=$(psql "$DATABASE_URL" -q -v ON_ERROR_STOP=1 -f "$f" 2>&1); then
    echo "$salida" | grep "TODO OK" | sed 's/.*NOTICE: */  /'
  else
    echo "  FALLA $f:"; echo "$salida" | grep -E "FALLA|ERROR" | sed 's/^/    /'
    fallas=1
  fi
done
exit $fallas
