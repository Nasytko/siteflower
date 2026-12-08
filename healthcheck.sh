#!/usr/bin/env bash
# =============================================================================
# healthcheck.sh — единая проверка живности «БУКЕТ №1» для деплоя, отката и
# ручных операций (compose-проект shopbuket1).
#
# Автор проекта: Pavel Nasytko <paulnasytko@gmail.com>
#
# Режимы:
#   ./healthcheck.sh                 # production (полная проверка)
#   ./healthcheck.sh --startup       # контейнеры + локальный HTTP (без домена)
#   ./healthcheck.sh --preflight     # env + Nginx/HSTS/сертификат (без контейнеров)
#   ./healthcheck.sh --production    # полный гейт: docker + API + публичный HTTPS
#   ./healthcheck.sh --seo           # каталожные URL / редиректы / sitemap
#   --quiet                          # только код возврата, без логов
#
# Коды выхода: 0 — всё зелено | 1 — временно недоступно (деплой продолжает
# ждать) | 2 — настроено неверно (Nginx/домен/TLS, ждать бессмысленно).
#
# Ничего не меняет: только читает docker/HTTP/файлы. erpbuket1 не опрашивает.
# =============================================================================
# shopbuket1 healthcheck — used by deploy/rollback and manual ops.
#
# Exit: 0 ok | 1 transient | 2 permanent

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=deploy/lib/common.sh
source "${SCRIPT_DIR}/deploy/lib/common.sh"
# shellcheck source=deploy/lib/nginx.sh
source "${SCRIPT_DIR}/deploy/lib/nginx.sh"
SHOPBUKET1_NGINX_LIB_LOADED=1
# shellcheck source=deploy/lib/health.sh
source "${SCRIPT_DIR}/deploy/lib/health.sh"

MODE="production"
while [[ $# -gt 0 ]]; do
  case "$1" in
    --startup) MODE="startup" ;;
    --preflight) MODE="preflight" ;;
    --production) MODE="production" ;;
    --seo) MODE="seo" ;;
    --quiet) SHOPBUKET1_HEALTH_QUIET=1 ;;
    -h|--help)
      cat <<'EOF'
Usage: ./healthcheck.sh [--startup|--preflight|--production|--seo] [--quiet]
EOF
      exit 0
      ;;
    *)
      die "Unknown argument: $1"
      ;;
  esac
  shift
done

rc=0
run_healthcheck_mode "$MODE" || rc=$?
exit "$rc"
