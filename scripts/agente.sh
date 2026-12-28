#!/usr/bin/env bash
# Corre un agente a mano en simulado, en una base local desechable y sin credenciales.
#   scripts/agente.sh radar            paso por omisión
#   scripts/agente.sh jefe vigilar     un paso en particular
#   scripts/agente.sh todos            datos de ejemplo: corre los siete, uno tras otro
# En el proyecto de Supabase, lo mismo se hace desde /admin/agentes («Correr en simulado») o en el editor de SQL:
#   select public.crm_agente_correr('<id de la cuenta>', 'radar');   -- con tu sesión
#   select privado.despertar_agente('radar', '{"simulado": true, "cuenta": "<id de la cuenta>"}');
set -euo pipefail
cd "$(dirname "$0")/.."
export PRUEBAS_DB_URL="${PRUEBAS_DB_URL:-$(bash scripts/bd-pruebas.sh | tail -1)}"
export DENO_NO_PACKAGE_JSON=1
correr() { deno run --allow-env --allow-net=127.0.0.1 --allow-read --no-check=remote supabase/functions/agentes/correr.ts "$@"; }
if [ "${1:-}" = "todos" ]; then for a in radar noticias linkedin anuncios correo diseno jefe whatsapp; do correr "$a"; done; else correr "$@"; fi
psql "$PRUEBAS_DB_URL" -c "select agente, tipo, modo, left(resumen, 70) as resumen from crm.aprobaciones order by creada_en desc limit 20"
