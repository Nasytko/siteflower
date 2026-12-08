#!/usr/bin/env bash
# =============================================================================
#  deploy.sh — деплой приложения «БУКЕТ №1» (compose-проект shopbuket1) на VPS.
#
#  Автор проекта: Pavel Nasytko <paulnasytko@gmail.com>
#
#  Обновляется только приложение. Сервер не переустанавливается (для этого есть
#  ./install.sh и ./provision-nginx.sh), соседний стек erpbuket1 не трогается.
#
#  Что происходит за один запуск (./deploy.sh staging):
#    1. flock — параллельный второй деплой невозможно запустить;
#    2. fail-closed проверка /etc/shopbuket1/production.env (нет секрета — выходим до
#       любых изменений на сервере);
#    3. preflight домена и Nginx (site-файл shopbuket1, HSTS, сертификат);
#    4. git: fetch + checkout на целевой коммит; наружу — только 40-символьный SHA;
#    5. docker build shopbuket1-api:<sha12> и shopbuket1-web:<sha12> с OCI-меткой
#       коммита и меткой принадлежности стеку;
#    6. pg_dump -Fc + структурная проверка — обязательно до миграций;
#    7. prisma migrate deploy на живой БД тем же неизменяемым id образа;
#    8. проверка живой схемы (erp_sku_registry + каталог миграций) ПЕРЕД переключением;
#    9. пересоздание api/web (+ worker, если включены интеграции) с --remove-orphans;
#   10. healthcheck запуска и публичный production-healthcheck (HTTPS/HSTS);
#   11. запись release-метаданных и уборка — деплой не оставляет мусора.
#
#  Что убирается автоматически (то же самое делает ./deploy.sh cleanup):
#   * старые теги образов shopbuket1-api / shopbuket1-web (остаётся newest 5 на репо);
#   * висячие (dangling) образы, помеченные com.siteflower.stack=shopbuket1;
#   * орфанные контейнеры compose (например worker, если интеграции выключили);
#   * завершённые one-off контейнеры после «compose run» старше часа;
#   * release-метаданные сверх SHOPBUKET1_RELEASE_METADATA_KEEP (current/previous защищены);
#   * отчёты preflight и «.superseded»-маркеры сверх ретенции (latest защищён);
#   * .tmp-*.dump и .json.tmp, оставленные прерванными запусками;
#   * git-worktree возвращается из detached HEAD в исходную ветку.
#
#  Чего никогда не делает:
#   * docker system prune --volumes, docker volume prune, удаление томов;
#   * prisma migrate reset / prisma db push / DROP DATABASE боевой базы;
#   * автоматический откат PostgreSQL — только явное решение оператора;
#   * любые действия над erpbuket1 и чужими образами/контейнерами;
#   * удаление последнего дампа и бэкапов чаще, чем по BACKUP_RETENTION_DAYS.
#
#  Логи контейнеров ограничены самой compose-конфигурацией (json-file 20m × 5).
#  Кэш сборки BuildKit общий на хосте, поэтому он только показывается, а чистится
#  исключительно по явному флагу: ./deploy.sh cleanup --prune-cache
# =============================================================================
# Usage:
#   ./deploy.sh staging [--dry-run] [git-ref]      # VPS/dev-staging: backup + migrate + switch (no rehearsal DB)
#   ./deploy.sh production [--dry-run] [git-ref]   # future production: preflight rehearsal then deploy
#   ./deploy.sh [--dry-run] [git-ref]              # direct deploy (prefer release preflight)
#   ./deploy.sh cleanup [--dry-run] [--prune-cache]  # уборка мусора без деплоя
#   ./deploy.sh --help
#
# Never runs docker system prune --volumes.
# Never deletes erpbuket1 or other non-shopbuket1 Docker resources.
# Never auto-rolls back PostgreSQL.
# Never prisma migrate reset / db push / DROP DATABASE.

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=deploy/lib/common.sh
source "${SCRIPT_DIR}/deploy/lib/common.sh"
# shellcheck source=deploy/lib/nginx.sh
source "${SCRIPT_DIR}/deploy/lib/nginx.sh"
SHOPBUKET1_NGINX_LIB_LOADED=1
# shellcheck source=deploy/lib/health.sh
source "${SCRIPT_DIR}/deploy/lib/health.sh"
# shellcheck source=deploy/lib/migrate-image.sh
source "${SCRIPT_DIR}/deploy/lib/migrate-image.sh"

# Compose file interpolates ${SHOPBUKET1_ENV_FILE}; always export the default path.
export SHOPBUKET1_ENV_FILE="${SHOPBUKET1_ENV_FILE:-/etc/shopbuket1/production.env}"

MODE=""
DRY_RUN=0
REF=""
CLEANUP_PLAN=""
PRUNE_CACHE=0
while [[ $# -gt 0 ]]; do
  case "$1" in
    staging) MODE="staging"; shift ;;
    production) MODE="production"; shift ;;
    cleanup) MODE="cleanup"; shift ;;
    --dry-run) DRY_RUN=1; shift ;;
    --prune-cache) PRUNE_CACHE=1; shift ;;
    --cleanup-plan)
      [[ $# -ge 2 ]] || die "--cleanup-plan requires a path to an approved plan JSON"
      CLEANUP_PLAN="$2"
      shift 2
      ;;
    -h|--help|help)
      cat <<'EOF'
deploy.sh — деплой приложения «БУКЕТ №1» на VPS (compose-проект shopbuket1).
Автор проекта: Pavel Nasytko <paulnasytko@gmail.com>

Использование:
  ./deploy.sh staging [--dry-run] [git-ref]
  ./deploy.sh production [--dry-run] [git-ref]
  ./deploy.sh production --cleanup-plan <approved-plan.json> [git-ref]
  ./deploy.sh cleanup [--dry-run] [--prune-cache]
  ./deploy.sh [--dry-run] [git-ref]

staging        — рабочий VPS/dev-контур: обязательный бэкап → образ по SHA → миграции на
                 текущей БД → переключение api/web (изолированной репетиции нет)
production     — боевой путь: сначала preflight-репетиция на отдельной БД, потом деплой
cleanup        — только уборка мусора (образы, state-файлы, орфанные контейнеры, temp-дампы);
                 ничего не деплоит и не трогает базу
--cleanup-plan — глубокая чистка: ставит миграции только из подготовленного и approved
                 плана (никогда не ad-hoc DROP)
--dry-run      — показать план и то, что было бы удалено; ни git, ни docker, ни БД
--prune-cache  — в сочетании с cleanup: почистить кэш сборки BuildKit (общий на хосте,
                 замедлит следующую сборку erpbuket1; образы/томы не трогаются)
<git-ref>      — явный коммит / тег / ветка (валидируются)

Этапы боевого пути (production): flock → проверка env → Nginx/domain preflight →
git checkout на коммит → сборка образов с меткой SHA → pg_dump + проверка структуры →
репетиция миграций на shopbuket1_preflight_<sha12> → миграции на живой БД → проверка
схемы → пересоздание api/web --remove-orphans → healthcheck запуска → публичный
HTTPS/HSTS healthcheck → release-метаданные → уборка.

Безопасность: при сбое миграций контейнеры не переключаются; после переключения
автоматический откат приложения запрещён, если схема уже изменена (SCHEMA_ADVANCED=1);
PostgreSQL не откатывается автоматически никогда.

Forbidden (никогда не выполняется): prisma migrate reset, db push, DROP DATABASE.
Forbidden: docker volume prune, docker system prune --volumes, любые действия над erpbuket1.
См. также: ./scripts/release.sh {preflight|deploy|status|releases|restore-test|rollback}
EOF
      exit 0
      ;;
    *)
      if [[ -z "$REF" ]]; then
        REF="$1"
        shift
      else
        die "Unexpected argument: $1"
      fi
      ;;
  esac
done
export SHOPBUKET1_CLEANUP_PLAN="${CLEANUP_PLAN}"
# Retention helpers delete through retention_rm(), which honours this flag — so
# "--dry-run" reports removals instead of performing them.
export SHOPBUKET1_DRY_RUN="${DRY_RUN}"

NEW_API_IMAGE=""
NEW_WEB_IMAGE=""
PREV_API_IMAGE=""
PREV_WEB_IMAGE=""
# Immutable API image id pinned by preflight (rehearsal); live migrate must reuse it.
PREFLIGHT_PINNED_API_IMAGE_ID=""
# Set only after containers are about to be replaced (rollback applies then).
DEPLOY_STARTED=0
DEPLOY_INTERRUPTED=0
# Set after successful live migrate in this process — blocks unsafe app-image rollback.
SCHEMA_ADVANCED=0

rollback_app_images() {
  if [[ "${SCHEMA_ADVANCED:-0}" -eq 1 ]]; then
    log "Refusing automatic app-image rollback: live schema was advanced by this deploy."
    log "Previous images may be incompatible with the current DB. Prefer a forward fix."
    log "DB restore requires explicit operator approval — not performed here."
    return 1
  fi
  if [[ -z "${PREV_API_IMAGE:-}" || -z "${PREV_WEB_IMAGE:-}" ]]; then
    log "No previous release images recorded — cannot auto-rollback containers"
    return 0
  fi
  assert_shopbuket1_owned_name "$PREV_API_IMAGE" "image"
  assert_shopbuket1_owned_name "$PREV_WEB_IMAGE" "image"
  log "Rolling back containers to ${PREV_API_IMAGE} / ${PREV_WEB_IMAGE}"
  export SHOPBUKET1_API_IMAGE="$PREV_API_IMAGE"
  export SHOPBUKET1_WEB_IMAGE="$PREV_WEB_IMAGE"
  compose up -d api web || true
}

on_err() {
  local code=$?
  if [[ "$DEPLOY_INTERRUPTED" -eq 1 ]]; then
    exit "$code"
  fi
  if [[ "$DEPLOY_STARTED" -eq 1 ]]; then
    log "Deploy failed after container switch (exit ${code})."
    log "Database migrations are NOT reverted automatically."
    if ! rollback_app_images; then
      log "Left new containers in place (or failed switch) to avoid schema/app mismatch."
    fi
  else
    log "Deploy aborted early (exit ${code}) before container switch — running app untouched."
  fi
  exit "$code"
}

on_interrupt() {
  DEPLOY_INTERRUPTED=1
  log "Deploy interrupted (SIGINT/SIGTERM). Lock will release on process exit."
  if [[ "$DEPLOY_STARTED" -eq 1 ]]; then
    log "Interrupt after container switch — evaluating app rollback safety."
    rollback_app_images || true
  else
    log "Interrupt before container switch — running app untouched."
  fi
  exit 130
}

trap on_err ERR
trap on_interrupt INT TERM

# die() exits directly and bypasses the ERR trap, so the worktree cleanup lives on EXIT.
# No-op unless this process actually detached the checkout.
on_exit() {
  local code=$?
  git_worktree_restore "$SCRIPT_DIR" || true
  return "$code"
}
trap on_exit EXIT

require_docker_access() {
  require_cmd docker
  docker info >/dev/null 2>&1 || die "Docker not reachable (join 'docker' group or use sudo carefully)"
}

resolve_ref() {
  # Prints ONLY the commit SHA on stdout. All diagnostics go via log/die → stderr
  # so callers can safely use: rev="$(resolve_ref)"
  cd "$SCRIPT_DIR"
  require_cmd git
  if [[ -n "$REF" ]]; then
    validate_git_ref "$REF"
    log "Fetching and checking out ref: $REF"
    git fetch --tags --prune origin 1>&2
    git rev-parse --verify "$REF^{commit}" >/dev/null
    # Запоминаем, откуда стартовали: в конце деплоя checkout вернётся на ветку,
    # иначе серверный репозиторий навсегда останется в detached HEAD.
    git_worktree_remember "$SCRIPT_DIR"
    git checkout --detach "$REF" 1>&2
    SHOPBUKET1_WORKTREE_DETACHED=1
  else
    local dirty
    dirty="$(git status --porcelain)"
    if [[ -n "$dirty" ]]; then
      log "Dirty paths:"
      printf '%s\n' "$dirty" >&2
      die "Working tree is dirty. Commit/stash mode changes, or deploy an explicit ref: ./deploy.sh <sha>"
    fi
    local branch
    branch="$(git rev-parse --abbrev-ref HEAD)"
    if [[ "$branch" != "HEAD" ]]; then
      log "Fetching origin/${branch}"
      git fetch --tags --prune origin 1>&2
      if git show-ref --verify --quiet "refs/remotes/origin/${branch}"; then
        git pull --ff-only "origin" "$branch" 1>&2
      else
        log "No origin/${branch} remote-tracking branch — using local HEAD"
      fi
    fi
  fi
  local sha
  sha="$(git rev-parse HEAD)"
  if [[ ! "$sha" =~ ^[0-9a-f]{40}$ ]]; then
    die "git rev-parse HEAD returned invalid SHA: ${sha}"
  fi
  printf '%s\n' "$sha"
}

tag_images() {
  local rev="$1"
  if [[ ! "$rev" =~ ^[0-9a-f]{40}$ ]]; then
    die "tag_images expects a 40-char commit SHA, got: ${rev}"
  fi
  local short="${rev:0:12}"
  NEW_API_IMAGE="shopbuket1-api:${short}"
  NEW_WEB_IMAGE="shopbuket1-web:${short}"
  assert_shopbuket1_owned_name "$NEW_API_IMAGE" "image"
  assert_shopbuket1_owned_name "$NEW_WEB_IMAGE" "image"
  export SHOPBUKET1_API_IMAGE="$NEW_API_IMAGE"
  export SHOPBUKET1_WEB_IMAGE="$NEW_WEB_IMAGE"
}

remember_previous_images() {
  if [[ -f "$SHOPBUKET1_CURRENT_FILE" ]]; then
    local meta
    meta="$(cat "$SHOPBUKET1_CURRENT_FILE" 2>/dev/null || true)"
    if [[ -n "$meta" && -f "$meta" ]]; then
      PREV_API_IMAGE="$(json_field "$meta" api_image || true)"
      PREV_WEB_IMAGE="$(json_field "$meta" web_image || true)"
    fi
  fi
}

build_images() {
  local rev_for_label="${rev:-}"
  [[ "$rev_for_label" =~ ^[0-9a-f]{40}$ ]] || die "build_images requires deploy revision SHA in scope"

  # Prefer the immutable image already pinned in preflight (same commit).
  # Never treat unverified shopbuket1-api:local as the migrate source of truth.
  if [[ -n "${PREFLIGHT_PINNED_API_IMAGE_ID:-}" ]]; then
    if ! docker image inspect "$PREFLIGHT_PINNED_API_IMAGE_ID" >/dev/null 2>&1; then
      die "Preflight-pinned API image id ${PREFLIGHT_PINNED_API_IMAGE_ID} unavailable — re-run preflight"
    fi
    if ! docker image inspect "$NEW_API_IMAGE" >/dev/null 2>&1 \
      || [[ "$(docker_image_id "$NEW_API_IMAGE")" != "$PREFLIGHT_PINNED_API_IMAGE_ID" ]]; then
      die "Preflight-pinned API image id ${PREFLIGHT_PINNED_API_IMAGE_ID} is not tagged as ${NEW_API_IMAGE} — re-run preflight"
    fi
    export SHOPBUKET1_API_IMAGE_ID="$PREFLIGHT_PINNED_API_IMAGE_ID"
    export SHOPBUKET1_API_IMAGE="$NEW_API_IMAGE"
    export SHOPBUKET1_API_IMAGE_TAG="$NEW_API_IMAGE"
    export SHOPBUKET1_API_IMAGE_GIT_SHA="$rev_for_label"
    # Full re-verify: id + OCI git SHA + migration manifest
    assert_pinned_api_image "$rev_for_label"
    log "Reusing preflight-pinned API image ${NEW_API_IMAGE} id=${PREFLIGHT_PINNED_API_IMAGE_ID}"
    cleanup_stale_api_local_alias "$NEW_API_IMAGE"
    sync_api_local_alias "$NEW_API_IMAGE"
  elif release_api_image_usable "$NEW_API_IMAGE" "$rev_for_label"; then
    log "Reusing verified API image ${NEW_API_IMAGE} after full label+manifest check"
    cleanup_stale_api_local_alias "$NEW_API_IMAGE"
    sync_api_local_alias "$NEW_API_IMAGE"
    pin_release_api_image_identity "$NEW_API_IMAGE" "$rev_for_label"
  else
    log "Building API image ${NEW_API_IMAGE} (SITEFLOWER_GIT_SHA=${rev_for_label})"
    docker build \
      -f "$SCRIPT_DIR/deploy/Dockerfile.api" \
      --build-arg "SITEFLOWER_GIT_SHA=${rev_for_label}" \
      -t "$NEW_API_IMAGE" \
      "$SCRIPT_DIR"
    pin_release_api_image_identity "$NEW_API_IMAGE" "$rev_for_label"
  fi
  export SHOPBUKET1_API_IMAGE="$NEW_API_IMAGE"

  log "Building Web image ${NEW_WEB_IMAGE}"
  docker build \
    -f "$SCRIPT_DIR/deploy/Dockerfile.web" \
    --build-arg "API_URL=http://api:3001" \
    --build-arg "SITEFLOWER_GIT_SHA=${rev_for_label}" \
    --build-arg "NEXT_PUBLIC_SITE_URL=${NEXT_PUBLIC_SITE_URL}" \
    --build-arg "S3_PUBLIC_BASE_URL=${S3_PUBLIC_BASE_URL:-}" \
    --build-arg "MEDIA_PUBLIC_BASE_URL=${MEDIA_PUBLIC_BASE_URL:-}" \
    -t "$NEW_WEB_IMAGE" \
    -t shopbuket1-web:local \
    "$SCRIPT_DIR"
}

backup_before_migrate() {
  local label="${1:-pre-migrate}"
  log "Taking pre-migrate PostgreSQL backup (label=${label})"
  "$SCRIPT_DIR/backup.sh" "$label"
}

migrate() {
  local image="${SHOPBUKET1_API_IMAGE:-}"
  local live_id rev_for_label="${rev:-}"
  [[ -n "$image" ]] || die "SHOPBUKET1_API_IMAGE unset before live migrate"
  [[ "$image" == "$NEW_API_IMAGE" ]] \
    || die "Live migrate image (${image}) must equal release tag (${NEW_API_IMAGE})"
  [[ "$rev_for_label" =~ ^[0-9a-f]{40}$ ]] || die "migrate requires deploy revision SHA"
  export SHOPBUKET1_API_IMAGE_GIT_SHA="$rev_for_label"
  assert_pinned_api_image "$rev_for_label"
  live_id="$(docker_image_id "$SHOPBUKET1_API_IMAGE_ID")"
  if [[ -n "${PREFLIGHT_PINNED_API_IMAGE_ID:-}" ]]; then
    [[ "$live_id" == "$PREFLIGHT_PINNED_API_IMAGE_ID" ]] \
      || die "Live migrate image id (${live_id}) != preflight-pinned id (${PREFLIGHT_PINNED_API_IMAGE_ID})"
  fi
  log "Running prisma migrate deploy via immutable id=${live_id} (tag=${image})"
  # DEPLOY_STARTED is still 0 — migrate failure leaves production API/Web untouched.
  compose_migrate_with_pinned_api_image "${DATABASE_URL}"
  SCHEMA_ADVANCED=1
  log "Live migrate finished — SCHEMA_ADVANCED=1 (auto app rollback disabled)"
}

# Post-migrate gate before switching api/web.
# Uses live catalog/_prisma_migrations — not migrate deploy exit code alone.
post_migrate_verify() {
  # shellcheck source=deploy/lib/preflight.sh
  source "${SCRIPT_DIR}/deploy/lib/preflight.sh"
  log "Stage: verify live schema state (migrations + erp_sku + payment/telegram)"
  verify_live_schema_state || die "Live schema state verification failed — refusing container switch"
}

integration_worker_enabled() {
  [[ "${INTEGRATION_ENABLED:-false}" == "true" && "${INTEGRATION_MODE:-DISABLED}" != "DISABLED" ]]
}

# Пересоздаёт api/web и убирает орфанные контейнеры этого compose-проекта: worker,
# оставшийся после выключения интеграций, или сервис, удалённый из
# deploy/docker-compose.prod.yml. Тома и соседний стек erpbuket1 не трогаются.
bring_up() {
  log "Starting shopbuket1 stack"
  compose up -d postgres
  if integration_worker_enabled; then
    log "Integrations enabled — starting api/web/worker"
    # Одной командой: отдельный up worker иначе попал бы под --remove-orphans.
    compose --profile integrations up -d --force-recreate --remove-orphans api web worker
  else
    compose up -d --force-recreate --remove-orphans api web
  fi
}

# Static domain/Nginx checks before build/migrate (permanent failures only).
preflight_storefront() {
  log "Stage: preflight storefront (domain + Nginx site/HSTS/cert)"
  local rc=0
  run_healthcheck_mode preflight || rc=$?
  if [[ "$rc" -ne 0 ]]; then
    die "Preflight failed (exit ${rc}): ${HEALTH_LAST_REASON:-fix production.env / shopbuket1 Nginx site for ${SHOPBUKET1_CANONICAL_PUBLIC_HOST}}. No containers were switched."
  fi
  log "Preflight OK for ${SHOPBUKET1_CANONICAL_PUBLIC_HOST}"
}

# Wait until local containers answer (502/starting = retry).
wait_startup_ready() {
  local i rc max_attempts="${SHOPBUKET1_STARTUP_ATTEMPTS:-36}"
  local sleep_s="${SHOPBUKET1_STARTUP_SLEEP_SECONDS:-5}"
  log "Waiting for startup readiness (up to ${max_attempts}×${sleep_s}s)"
  for i in $(seq 1 "$max_attempts"); do
    rc=0
    SHOPBUKET1_HEALTH_QUIET=1 run_healthcheck_mode startup || rc=$?
    if [[ "$rc" -eq 0 ]]; then
      log "Startup ready (attempt ${i}/${max_attempts})"
      return 0
    fi
    if [[ "$rc" -eq 2 ]]; then
      die "Startup hit a permanent error (attempt ${i}): ${HEALTH_LAST_REASON:-unknown}"
    fi
    log "Startup not ready yet (${i}/${max_attempts}): ${HEALTH_LAST_REASON:-containers warming}; retry in ${sleep_s}s"
    sleep "$sleep_s"
  done
  # One verbose dump for diagnosis.
  run_healthcheck_mode startup || true
  die "Startup readiness timed out after ${max_attempts} attempts. Last: ${HEALTH_LAST_REASON:-unknown}. Check: docker logs shopbuket1-web --tail 80"
}

# Final public HTTPS/HSTS gate; short retry for residual 502 only.
wait_production_healthy() {
  local i rc max_attempts="${SHOPBUKET1_PRODUCTION_ATTEMPTS:-12}"
  local sleep_s="${SHOPBUKET1_PRODUCTION_SLEEP_SECONDS:-5}"
  log "Running production healthcheck (up to ${max_attempts}×${sleep_s}s)"
  for i in $(seq 1 "$max_attempts"); do
    rc=0
    run_healthcheck_mode production || rc=$?
    if [[ "$rc" -eq 0 ]]; then
      log "Production healthcheck OK (attempt ${i}/${max_attempts})"
      return 0
    fi
    if [[ "$rc" -eq 2 ]]; then
      die "Production healthcheck permanent failure (attempt ${i}): ${HEALTH_LAST_REASON:-fix Nginx/HSTS/domain}. ERP was not modified."
    fi
    log "Production not ready yet (${i}/${max_attempts}): ${HEALTH_LAST_REASON:-transient}; retry in ${sleep_s}s"
    sleep "$sleep_s"
  done
  die "Production healthcheck timed out after ${max_attempts} attempts. Last: ${HEALTH_LAST_REASON:-unknown}"
}

# Единая точка удаления docker-объектов: уважает --dry-run и не считает отказ ошибкой
# (образ, который всё ещё нужен контейнеру, docker не отдаст — так и надо).
docker_rm_guarded() {
  local what="$1" ref="$2"
  shift 2
  if [[ "${SHOPBUKET1_DRY_RUN:-0}" == "1" ]]; then
    log "DRY-RUN cleanup: would remove ${what} ${ref}"
    return 0
  fi
  if "$@" >/dev/null 2>&1; then
    log "Cleanup: removed ${what} ${ref}"
  else
    log "Cleanup: kept ${what} ${ref} (still referenced or not removable)"
  fi
}

# Теги, на которые всё ещё указывает откат (current/previous release metadata).
release_protected_image_refs() {
  local pointer meta
  for pointer in "$SHOPBUKET1_CURRENT_FILE" "$SHOPBUKET1_PREVIOUS_FILE"; do
    [[ -f "$pointer" ]] || continue
    meta="$(tr -d '\r\n' <"$pointer")"
    [[ -n "$meta" && -f "$meta" ]] || continue
    printf '%s\n' "$(json_field "$meta" api_image)"
    printf '%s\n' "$(json_field "$meta" web_image)"
  done
}

# Старые теги релизов: оставляем newest N на репозиторий, но всегда держим те, на
# которые ссылается current/previous — иначе rollback станет невозможным.
prune_old_shopbuket1_images() {
  local keep="${SHOPBUKET1_IMAGE_TAGS_KEEP:-5}"
  [[ "$keep" =~ ^[0-9]+$ ]] && [[ "$keep" -gt 0 ]] || keep=5
  log "Pruning old shopbuket1 images only (keeping newest ${keep} tags each; never erpbuket1)"
  local protect
  protect="$(release_protected_image_refs)"
  local repo
  for repo in shopbuket1-api shopbuket1-web; do
    assert_shopbuket1_owned_name "$repo" "image-repo"
    docker images "$repo" --format '{{.CreatedAt}} {{.Repository}}:{{.Tag}} {{.ID}}' \
      | tr -d '\r' \
      | sort -r \
      | awk 'NR>'"$keep"' {print $NF, $(NF-1)}' \
      | while read -r id ref; do
          [[ -n "$id" && -n "$ref" ]] || continue
          assert_shopbuket1_owned_name "${ref%%:*}" "image-repo"
          if [[ "$ref" == "<none>:<none>" ]]; then
            continue
          fi
          if grep -qxF "$ref" <<<"$protect"; then
            log "Keeping ${ref}: current/previous release still points at it"
            continue
          fi
          docker_rm_guarded "image tag" "$ref" docker image rm "$id"
        done
  done
}

# «Висячие» образы — то, что остаётся после перетегирования shopbuket1-*:local на новую
# сборку. Отбор по метке com.siteflower.stack=shopbuket1 из Dockerfile, поэтому образы
# erpbuket1 и всё без метки под удаление попасть не могут (inspect проверяется второй раз).
prune_dangling_shopbuket1_images() {
  local ids id label
  ids="$(docker images --filter "dangling=true" --filter "label=${SHOPBUKET1_IMAGE_STACK_LABEL}" \
    --format '{{.ID}}' 2>/dev/null | tr -d '\r' | sort -u || true)"
  if [[ -z "$ids" ]]; then
    log "No dangling shopbuket1 build leftovers"
    return 0
  fi
  while IFS= read -r id; do
    [[ -n "$id" ]] || continue
    label="$(docker image inspect \
      -f "{{index .Config.Labels \"${SHOPBUKET1_IMAGE_STACK_LABEL_KEY}\"}}" "$id" 2>/dev/null \
      | tr -d '\r\n')"
    if [[ "$label" != "shopbuket1" ]]; then
      log "Skipping dangling ${id}: stack label is '${label:-<none>}' (not shopbuket1)"
      continue
    fi
    docker_rm_guarded "dangling image" "$id" docker image rm "$id"
  done <<<"$ids"
}

# «compose run --rm» убирает контейнер сам, но SIGKILL оставляет его остановленным.
# Берём только one-off контейнеры проекта shopbuket1, завершённые больше часа назад.
prune_stale_oneoff_containers() {
  local ids id name
  ids="$(docker ps -aq \
    --filter "name=${SHOPBUKET1_PROJECT_NAME}-" \
    --filter "label=com.docker.compose.project=${SHOPBUKET1_PROJECT_NAME}" \
    --filter "label=com.docker.compose.oneoff=True" \
    --filter "status=exited" \
    --filter "until=1h" 2>/dev/null | tr -d '\r' || true)"
  if [[ -z "$ids" ]]; then
    log "No stale one-off shopbuket1 containers"
    return 0
  fi
  while IFS= read -r id; do
    [[ -n "$id" ]] || continue
    name="$(docker inspect -f '{{.Name}}' "$id" 2>/dev/null | tr -d '\r/' || true)"
    if [[ -z "$name" ]]; then
      continue
    fi
    assert_shopbuket1_owned_name "$name" "container"
    docker_rm_guarded "one-off container" "$name" docker rm "$id"
  done <<<"$ids"
}

# Кэш сборки BuildKit общий на хосте: показываем размер, удаляем только по флагу.
report_build_cache() {
  local total
  total="$(docker builder du 2>/dev/null | tr -d '\r' | awk '/^Total/ {print $NF}' | tail -n1 || true)"
  if [[ -n "$total" ]]; then
    log "BuildKit cache: ${total} (общий на хосте). Очистка: ./deploy.sh cleanup --prune-cache"
  fi
}

prune_build_cache() {
  if [[ "${PRUNE_CACHE:-0}" != "1" ]]; then
    return 0
  fi
  local keep_bytes="${SHOPBUKET1_BUILD_CACHE_KEEP_BYTES:-2147483648}"
  log "--prune-cache: чистим кэш сборки BuildKit (keep-storage ${keep_bytes} bytes)"
  log "Кэш на хосте общий: следующая сборка erpbuket1 станет медленнее."
  log "Удаляется только кэш сборки — образы, контейнеры и тома остаются нетронутыми."
  docker_rm_guarded "build cache" "BuildKit" docker builder prune -f --keep-storage "$keep_bytes"
}

# Осиротевшие репетиционные БД (shopbuket1_preflight_*) остаются только после жёсткого
# убийства процесса посреди preflight. Показываем список и готовую команду: DROP базы
# остаётся осознанным решением оператора, а не побочным эффектом деплоя.
report_orphan_rehearsal_dbs() {
  if [[ ! -r "$SHOPBUKET1_ENV_FILE" ]]; then
    log "Orphan rehearsal DBs: отчёт пропущен (нет читаемого ${SHOPBUKET1_ENV_FILE})"
    return 0
  fi
  local out db
  load_env_file "$SHOPBUKET1_ENV_FILE"
  if [[ -z "${POSTGRES_USER:-}" ]]; then
    log "Orphan rehearsal DBs: отчёт пропущен (POSTGRES_USER не задан)"
    return 0
  fi
  # Только SELECT по каталогу БД: список ничего не удаляет.
  out="$(compose exec -T postgres psql -U "$POSTGRES_USER" -d postgres -tAc \
    "SELECT datname FROM pg_database WHERE datname LIKE 'shopbuket1\_preflight\_%'" \
    </dev/null 2>/dev/null | tr -d '\r' || true)"
  if [[ -z "$out" ]]; then
    log "Orphan rehearsal DBs: none (или postgres недоступен)"
    return 0
  fi
  while IFS= read -r db; do
    [[ -n "$db" ]] || continue
    # Тот же контракт, что у assert_preflight_db_name, но без зависимости от preflight.sh.
    if [[ "$db" != shopbuket1_preflight_* ]] || [[ ! "$db" =~ ^shopbuket1_preflight_[A-Za-z0-9_]+$ ]]; then
      log "Ignoring unexpected database name: $db"
      continue
    fi
    log "Orphan rehearsal DB: ${db} — удалить можно только осознанно (см. docs/release-runbook.md §8)"
  done <<<"$out"
}

cmd_cleanup() {
  log "Stage: cleanup только (без деплоя, без миграций, без переключения контейнеров)"
  log "state=${SHOPBUKET1_STATE_DIR} · releases=${SHOPBUKET1_RELEASES_DIR}"
  log "preflight=${SHOPBUKET1_PREFLIGHT_DIR} · backups=${SHOPBUKET1_BACKUP_DIR}"
  # flock отсутствует только на не-Linux хостах (например Git Bash) — там и так параллельно
  # некому мешать; на VPS lock обязателен, чтобы не мешать идущему деплою.
  if command -v flock >/dev/null 2>&1; then
    acquire_lock
  else
    log "flock недоступен — lock не запрошен"
  fi
  post_deploy_cleanup
  if [[ "${SHOPBUKET1_DRY_RUN:-0}" == "1" ]]; then
    log "DRY-RUN complete — no changes made"
  else
    log "Cleanup complete — запущенный стек не менялся (только удалены лишние артефакты)"
  fi
}

# Полный цикл уборки: вызывается в конце успешного деплоя и командой ./deploy.sh cleanup.
# Не трогает тома, медиа, .env, backups вне ретенции и соседний стек erpbuket1.
post_deploy_cleanup() {
  log "Stage: cleanup (ops state + images + orphan containers)"
  prune_release_metadata
  prune_preflight_reports
  prune_stale_tmp_dumps
  if command -v docker >/dev/null 2>&1 && docker info >/dev/null 2>&1; then
    prune_old_shopbuket1_images
    prune_dangling_shopbuket1_images
    prune_stale_oneoff_containers
    report_build_cache
    report_orphan_rehearsal_dbs
    prune_build_cache
  else
    log "Docker недоступен — пропущены очистка образов, орфанных контейнеров и отчёт по кэшу"
  fi
}

# Peek target SHA without checkout/fetch mutation when possible.
peek_target_sha() {
  cd "$SCRIPT_DIR"
  require_cmd git
  if [[ -n "$REF" ]]; then
    validate_git_ref "$REF"
    git rev-parse --verify "${REF}^{commit}" 2>/dev/null || die "Cannot resolve ref for dry-run: $REF"
    return 0
  fi
  git rev-parse HEAD
}

cmd_dry_run_direct() {
  log "=== DRY-RUN (direct deploy path) — no backup / migrate / build / switch ==="
  local current target
  current="$(git -C "$SCRIPT_DIR" rev-parse HEAD 2>/dev/null || echo unknown)"
  target="$(peek_target_sha)"
  target="${target//$'\r'/}"
  log "Current HEAD:  ${current}"
  log "Target commit: ${target}"
  if [[ -f "$SHOPBUKET1_CURRENT_FILE" ]]; then
    local meta
    meta="$(tr -d '\r\n' <"$SHOPBUKET1_CURRENT_FILE" 2>/dev/null || true)"
    if [[ -n "$meta" && -f "$meta" ]]; then
      log "Live release:  $(json_field "$meta" revision) ($(json_field "$meta" api_image))"
    fi
  else
    log "Live release:  (no current-release pointer)"
  fi
  cat <<EOF >&2
Planned stages (would run without --dry-run):
  1. acquire flock ${SHOPBUKET1_LOCK_FILE}
  2. validate ${SHOPBUKET1_ENV_FILE}
  3. Nginx/domain preflight
  4. resolve/checkout target ${target} (worktree restored to its branch afterwards)
  5. docker build shopbuket1-api / shopbuket1-web (OCI revision + com.siteflower.stack)
  6. pg_dump via ./backup.sh pre-migrate → ${SHOPBUKET1_BACKUP_DIR}
  7. prisma migrate deploy (live DB — irreversible automatically)
  8. recreate api/web --remove-orphans (+ worker if integrations)
  9. startup + production healthchecks
 10. write release metadata; cleanup: old/dangling shopbuket1 images, stale one-off
     containers, release + preflight state beyond retention, temp dump leftovers
On health failure after switch: app rollback only if schema was NOT advanced; DB never auto-restored.
Cleanup never touches volumes, media, .env, backups inside retention, or erpbuket1.
Read-only dry-run: no flock, git checkout/fetch, docker, backup, migrate, or release writes.
EOF
  log "DRY-RUN complete — no changes made"
}

cmd_dry_run_staging() {
  log "=== DRY-RUN (staging path) — strictly read-only ==="
  local current target
  current="$(git -C "$SCRIPT_DIR" rev-parse HEAD 2>/dev/null || echo unknown)"
  target="$(peek_target_sha)"
  target="${target//$'\r'/}"
  log "Current HEAD:  ${current}"
  log "Target commit: ${target}"
  log "Env file:      ${SHOPBUKET1_ENV_FILE}"
  log "Migrate image: shopbuket1-api:${target:0:12} (OCI git SHA + migration manifest required)"
  log "Rehearsal DB:  SKIPPED on staging (migrate runs on current POSTGRES_DB after backup)"
  cat <<EOF >&2
Planned staging stages for ./deploy.sh staging ${REF:-}:
  1. flock ${SHOPBUKET1_LOCK_FILE}
  2. validate ${SHOPBUKET1_ENV_FILE} + Nginx/domain preflight
  3. resolve/checkout ${target} (по завершении checkout вернётся на исходную ветку)
  4. build/reuse shopbuket1-api:<sha12> with SITEFLOWER_GIT_SHA + migration manifest check
  5. build shopbuket1-web:<sha12> (тот же OCI revision + com.siteflower.stack label)
  6. ./backup.sh staging-pre-migrate (mandatory)
  7. prisma migrate deploy on CURRENT staging DB via pinned immutable image id
  8. verify live schema (erp_sku + required migrations)
  9. recreate api/web --remove-orphans; startup + healthchecks
 10. write release metadata; cleanup: image tags beyond newest ${SHOPBUKET1_IMAGE_TAGS_KEEP:-5},
     dangling shopbuket1 images, stale one-off containers, release/preflight state, temp dumps
Skipped vs production: isolated shopbuket1_preflight_* rehearsal DB.
Forbidden: migrate reset, db push, DROP DATABASE, volume prune, auto PG rollback.
Cleanup never touches volumes, media, .env, erpbuket1, and never prunes the build cache
without --prune-cache.
Dry-run itself performs none of the stages above.
EOF
  log "DRY-RUN complete — no changes made"
}

# Staging/dev VPS path: same compose stack + current DB; no isolated rehearsal.
cmd_staging() {
  log "Stage: staging deploy (no isolated rehearsal DB)"
  acquire_lock
  require_docker_access
  [[ -f "$SHOPBUKET1_ENV_FILE" ]] || die "Missing $SHOPBUKET1_ENV_FILE — run sudo ./install.sh and edit secrets"
  validate_production_env
  preflight_storefront
  remember_previous_images

  local rev
  rev="$(resolve_ref)"
  rev="${rev//$'\r'/}"
  rev="$(printf '%s' "$rev" | tr -d '\n')"
  [[ "$rev" =~ ^[0-9a-f]{40}$ ]] || die "resolve_ref returned invalid revision: ${rev}"
  log "Staging revision ${rev}"

  tag_images "$rev"
  # Build/verify API image from target SHA (manifest + OCI label). No rehearsal DB.
  ensure_release_api_image "$rev"
  PREFLIGHT_PINNED_API_IMAGE_ID="${SHOPBUKET1_API_IMAGE_ID}"
  [[ -n "$PREFLIGHT_PINNED_API_IMAGE_ID" ]] || die "Staging API image was not pinned"
  log "Stage: build images (reuse pinned API id=${PREFLIGHT_PINNED_API_IMAGE_ID})"
  build_images

  compose up -d postgres
  local i
  for i in $(seq 1 30); do
    if docker inspect -f '{{.State.Health.Status}}' shopbuket1-postgres 2>/dev/null | grep -qx healthy; then
      break
    fi
    sleep 2
  done

  log "Stage: mandatory staging DB backup before migrate"
  backup_before_migrate "staging-pre-migrate"
  # Migrate current staging DB while DEPLOY_STARTED=0 (running api/web unchanged on failure).
  migrate
  post_migrate_verify

  DEPLOY_STARTED=1
  bring_up
  wait_startup_ready
  wait_production_healthy

  write_release_metadata "$rev" "$NEW_API_IMAGE" "$NEW_WEB_IMAGE"
  post_deploy_cleanup
  # git_worktree_restore вызывается из EXIT-ловушки: checkout снова на исходной ветке.

  log "Staging deploy succeeded: $rev (image=${NEW_API_IMAGE} id=${SHOPBUKET1_API_IMAGE_ID:-})"
}

main() {
  # Уборка без деплоя: состояние ops, образы, орфанные контейнеры, temp-дампы.
  if [[ "$MODE" == "cleanup" ]]; then
    [[ -z "${CLEANUP_PLAN}" ]] || die "--cleanup-plan относится только к ./deploy.sh production"
    [[ -z "${REF}" ]] || die "cleanup не принимает git-ref — деплой делают staging/production"
    cmd_cleanup
    exit 0
  fi

  # Кэш сборки общий на хосте (его же использует erpbuket1) — чистим только отдельной
  # командой, чтобы деплой никогда не замедлял соседний стек без спроса.
  if [[ "${PRUNE_CACHE}" -eq 1 ]]; then
    die "--prune-cache работает только с: ./deploy.sh cleanup --prune-cache"
  fi

  # Future production path: strict preflight rehearsal then deploy.
  if [[ "$MODE" == "production" ]]; then
    if [[ -n "${CLEANUP_PLAN}" ]]; then
      export SHOPBUKET1_CLEANUP_PLAN="$CLEANUP_PLAN"
    fi
    if [[ "$DRY_RUN" -eq 1 ]]; then
      exec bash "${SCRIPT_DIR}/scripts/release.sh" dry-run ${REF:+"$REF"}
    fi
    exec bash "${SCRIPT_DIR}/scripts/release.sh" production ${REF:+"$REF"}
  fi

  if [[ "$MODE" == "staging" ]]; then
    [[ -z "${CLEANUP_PLAN}" ]] || die "--cleanup-plan is only valid with: ./deploy.sh production --cleanup-plan <plan>"
    if [[ "$DRY_RUN" -eq 1 ]]; then
      cmd_dry_run_staging
      exit 0
    fi
    cmd_staging
    exit 0
  fi

  if [[ -n "${CLEANUP_PLAN}" ]]; then
    die "--cleanup-plan is only valid with: ./deploy.sh production --cleanup-plan <plan>"
  fi

  if [[ "$DRY_RUN" -eq 1 ]]; then
    cmd_dry_run_direct
    exit 0
  fi

  log "Stage: acquire deploy lock"
  acquire_lock
  log "Stage: require Docker access"
  require_docker_access
  [[ -f "$SHOPBUKET1_ENV_FILE" ]] || die "Missing $SHOPBUKET1_ENV_FILE — run sudo ./install.sh and edit secrets"
  log "Stage: validate production env ($SHOPBUKET1_ENV_FILE)"
  validate_production_env

  # Catch wrong domain / missing HSTS / bad site file before build or migrate.
  preflight_storefront

  log "Stage: remember previous release images"
  remember_previous_images

  local rev
  log "Stage: resolve git revision"
  rev="$(resolve_ref)"
  rev="${rev//$'\r'/}"
  rev="$(printf '%s' "$rev" | tr -d '\n')"
  [[ "$rev" =~ ^[0-9a-f]{40}$ ]] || die "resolve_ref returned invalid revision: ${rev}"
  log "Deploying revision $rev"

  # Prefer the two-stage path: ./scripts/release.sh preflight && ./scripts/release.sh deploy
  # Direct ./deploy.sh still works; set SHOPBUKET1_REQUIRE_PREFLIGHT=1 to enforce.
  # ./deploy.sh production always requires preflight via release.sh.
  if [[ "${SHOPBUKET1_REQUIRE_PREFLIGHT:-0}" == "1" ]]; then
    # shellcheck source=deploy/lib/preflight.sh
    source "${SCRIPT_DIR}/deploy/lib/preflight.sh"
    require_preflight_pass "$rev" >/dev/null
    PREFLIGHT_PINNED_API_IMAGE_ID="${SHOPBUKET1_API_IMAGE_ID:-}"
    [[ -n "$PREFLIGHT_PINNED_API_IMAGE_ID" ]] \
      || die "Preflight PASS report missing migrate_image_id — re-run preflight on this revision"
    log "Preflight pinned API image id=${PREFLIGHT_PINNED_API_IMAGE_ID}"
  fi

  tag_images "$rev"

  log "Stage: build images"
  build_images

  compose up -d postgres
  local i
  for i in $(seq 1 30); do
    if docker inspect -f '{{.State.Health.Status}}' shopbuket1-postgres 2>/dev/null | grep -qx healthy; then
      break
    fi
    sleep 2
  done

  # Migrate runs while DEPLOY_STARTED=0 so failure leaves the running app untouched.
  backup_before_migrate
  migrate
  post_migrate_verify

  DEPLOY_STARTED=1
  bring_up
  wait_startup_ready
  wait_production_healthy

  write_release_metadata "$rev" "$NEW_API_IMAGE" "$NEW_WEB_IMAGE"
  post_deploy_cleanup

  log "Deploy succeeded: $rev"
  log "Create/update SUPER_ADMIN if needed: ./admin-create.sh"
  log "Verify media: Admin → Медиа / Site Health → Проверить хранилище"
}

# Allow focused unit tests to source this file without starting a deploy.
if [[ "${BASH_SOURCE[0]}" == "$0" ]]; then
  main "$@"
fi
