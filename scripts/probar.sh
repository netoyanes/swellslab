#!/usr/bin/env bash
# Corre todas las pruebas de los agentes contra una base desechable, sin ninguna credencial.
#   scripts/probar.sh            todas
#   scripts/probar.sh radar      solo las de un agente
set -euo pipefail
cd "$(dirname "$0")/.."
export PRUEBAS_DB_URL="$(bash scripts/bd-pruebas.sh | tail -1)"
export DENO_NO_PACKAGE_JSON=1
# Sin secretos: cada adaptador cae en su versión simulada.
unset ANTHROPIC_API_KEY GOOGLE_PLACES_API_KEY RESEND_API_KEY RESEND_WEBHOOK_SECRETO LINKEDIN_TOKEN META_ADS_TOKEN SUPABASE_SERVICE_ROLE_KEY SUPABASE_URL || true
deno test --allow-env --allow-net=127.0.0.1 --allow-read --no-check=remote "supabase/functions/agentes/pruebas/${1:-}"*
