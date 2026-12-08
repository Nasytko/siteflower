#!/usr/bin/env bash
# Общие хелперы эксплуатационных скриптов shopbuket1.
# Файл только подключается (deploy.sh, backup.sh, scripts/release.sh, healthcheck.sh) —
# сам он ничего не запускает.
#
# Что здесь живёт:
#   * пути и identity продакшн-стека (compose-проект shopbuket1; сосед erpbuket1
#     не трогается никогда);
#   * log/die/require_cmd — весь служебный вывод строго в stderr, чтобы функции вида
#     resolve_ref могли возвращать значение через stdout;
#   * assert_shopbuket1_owned_name — отказ работать с чужими Docker-ресурсами;
#   * acquire_lock — flock, исключающий два параллельных деплоя;
#   * validate_production_env — fail-closed проверка секций /etc/shopbuket1/production.env
#     ДО любого изменения на сервере;
#   * write_release_metadata / prune_release_metadata / prune_preflight_reports /
#     prune_stale_tmp_dumps — история релизов и ретенция служебных файлов;
#   * git_worktree_remember / git_worktree_restore — возврат репозитория из detached HEAD,
#     чтобы деплой не оставлял checkout «в подвешенном» состоянии.
#
# Автор проекта: Pavel Nasytko <paulnasytko@gmail.com>
# shellcheck shell=bash

set -euo pipefail

# Production infrastructure identity (NOT a public domain).
SHOPBUKET1_PROJECT_NAME="${SHOPBUKET1_PROJECT_NAME:-shopbuket1}"
SHOPBUKET1_ENV_FILE="${SHOPBUKET1_ENV_FILE:-/etc/shopbuket1/production.env}"
SHOPBUKET1_OPT_DIR="${SHOPBUKET1_OPT_DIR:-/opt/shopbuket1}"
SHOPBUKET1_BACKUP_DIR="${SHOPBUKET1_BACKUP_DIR:-/var/backups/shopbuket1}"
SHOPBUKET1_STATE_DIR="${SHOPBUKET1_STATE_DIR:-/var/lib/shopbuket1}"
SHOPBUKET1_LOCK_FILE="${SHOPBUKET1_LOCK_FILE:-${SHOPBUKET1_STATE_DIR}/deploy.lock}"
SHOPBUKET1_COMPOSE_FILE="${SHOPBUKET1_COMPOSE_FILE:-deploy/docker-compose.prod.yml}"
SHOPBUKET1_NGINX_TEMPLATE="${SHOPBUKET1_NGINX_TEMPLATE:-deploy/nginx/shopbuket1.conf.template}"
SHOPBUKET1_NGINX_AVAILABLE="${SHOPBUKET1_NGINX_AVAILABLE:-/etc/nginx/sites-available/shopbuket1}"
SHOPBUKET1_NGINX_ENABLED="${SHOPBUKET1_NGINX_ENABLED:-/etc/nginx/sites-enabled/shopbuket1}"
SHOPBUKET1_RELEASES_DIR="${SHOPBUKET1_RELEASES_DIR:-${SHOPBUKET1_STATE_DIR}/releases}"
SHOPBUKET1_CURRENT_FILE="${SHOPBUKET1_CURRENT_FILE:-${SHOPBUKET1_STATE_DIR}/current-release}"
SHOPBUKET1_PREVIOUS_FILE="${SHOPBUKET1_PREVIOUS_FILE:-${SHOPBUKET1_STATE_DIR}/previous-release}"
SHOPBUKET1_PREFLIGHT_DIR="${SHOPBUKET1_PREFLIGHT_DIR:-${SHOPBUKET1_STATE_DIR}/preflight}"

# Retention of ops state. Every knob means "how many to keep", never "how many to
# delete": files referenced by current/previous/latest pointers are never removed.
SHOPBUKET1_RELEASE_METADATA_KEEP="${SHOPBUKET1_RELEASE_METADATA_KEEP:-10}"
SHOPBUKET1_PREFLIGHT_REPORTS_KEEP="${SHOPBUKET1_PREFLIGHT_REPORTS_KEEP:-20}"
SHOPBUKET1_PREFLIGHT_MARKERS_KEEP="${SHOPBUKET1_PREFLIGHT_MARKERS_KEEP:-3}"
SHOPBUKET1_TMP_DUMP_MAX_AGE_MINUTES="${SHOPBUKET1_TMP_DUMP_MAX_AGE_MINUTES:-180}"

# Sibling ERP stack on the same VPS — never touch these resources.
ERPBUKET1_PREFIX="${ERPBUKET1_PREFIX:-erpbuket1}"

# Ownership marker baked into our images (deploy/Dockerfile.{api,web}). Dangling-image
# cleanup selects on it, so erpbuket1 leftovers can never be matched.
SHOPBUKET1_IMAGE_STACK_LABEL_KEY="com.siteflower.stack"
SHOPBUKET1_IMAGE_STACK_LABEL="${SHOPBUKET1_IMAGE_STACK_LABEL_KEY}=shopbuket1"

# Always log to stderr so messages survive command substitution (e.g. rev="$(resolve_ref)").
log() { printf '%s %s\n' "$(date -u +'%Y-%m-%dT%H:%M:%SZ')" "$*" >&2; }
die() { log "ERROR: $*"; exit 1; }
require_cmd() { command -v "$1" >/dev/null 2>&1 || die "Required command not found: $1"; }

# Every retention helper deletes through this seam, so `--dry-run` stays honest:
# it reports what would be removed instead of removing it.
retention_rm() {
  local path="$1" what="${2:-file}"
  if [[ "${SHOPBUKET1_DRY_RUN:-0}" == "1" ]]; then
    log "DRY-RUN retention: would remove ${what} ${path}"
    return 0
  fi
  log "Retention: removing ${what} ${path}"
  rm -f "$path" || true
}

repo_root() {
  local here
  here="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
  printf '%s\n' "$here"
}

assert_shopbuket1_owned_name() {
  local name="$1"
  local kind="${2:-resource}"
  if [[ "$name" == "${ERPBUKET1_PREFIX}"* ]]; then
    die "Refusing to touch ${kind} owned by ${ERPBUKET1_PREFIX}: $name"
  fi
  if [[ "$name" != "${SHOPBUKET1_PROJECT_NAME}"* ]]; then
    die "Refusing to touch non-${SHOPBUKET1_PROJECT_NAME} ${kind}: $name"
  fi
}

load_env_file() {
  local file="${1:-$SHOPBUKET1_ENV_FILE}"
  [[ -f "$file" ]] || die "Missing env file: $file"
  [[ -r "$file" ]] || die "Env file not readable: $file"
  set -a
  # shellcheck disable=SC1090
  source "$file"
  set +a
}

compose() {
  local root
  root="$(repo_root)"
  [[ -n "${SHOPBUKET1_ENV_FILE:-}" ]] || die "SHOPBUKET1_ENV_FILE is not set"
  SHOPBUKET1_ENV_FILE="${SHOPBUKET1_ENV_FILE}" \
    docker compose \
      -p "$SHOPBUKET1_PROJECT_NAME" \
      -f "$root/$SHOPBUKET1_COMPOSE_FILE" \
      --env-file "$SHOPBUKET1_ENV_FILE" \
      "$@"
}

acquire_lock() {
  require_cmd flock
  mkdir -p "$SHOPBUKET1_STATE_DIR" "$(dirname "$SHOPBUKET1_LOCK_FILE")"
  exec 9>"$SHOPBUKET1_LOCK_FILE"
  if ! flock -n 9; then
    die "Another shopbuket1 deployment holds the lock ($SHOPBUKET1_LOCK_FILE)"
  fi
}

validate_git_ref() {
  local ref="${1:-}"
  [[ -n "$ref" ]] || die "Git ref is empty"
  if [[ ! "$ref" =~ ^[A-Za-z0-9._/-]+$ ]]; then
    die "Refused unsafe git ref: $ref"
  fi
  if [[ "$ref" == *".."* ]]; then
    die "Refused unsafe git ref: $ref"
  fi
}

# --- worktree hygiene -----------------------------------------------------------
# Deploy must not leave the server checkout in detached HEAD. The original position
# is recorded before the first checkout and restored once the deploy is finished.
# Restore never forces anything: a dirty worktree is reported and left alone.
SHOPBUKET1_WORKTREE_ORIG_REF=""
SHOPBUKET1_WORKTREE_DETACHED=0

git_worktree_remember() {
  local dir="$1"
  [[ -n "${SHOPBUKET1_WORKTREE_ORIG_REF:-}" ]] && return 0
  local ref
  ref="$(git -C "$dir" symbolic-ref --quiet --short HEAD 2>/dev/null \
    || git -C "$dir" rev-parse HEAD 2>/dev/null)" || return 0
  [[ "$ref" =~ ^[A-Za-z0-9._/-]+$ ]] || return 0
  SHOPBUKET1_WORKTREE_ORIG_REF="$ref"
}

git_worktree_restore() {
  local dir="$1"
  # Only undo a detach performed by this process — idempotent by design.
  [[ "${SHOPBUKET1_WORKTREE_DETACHED:-0}" == "1" ]] || return 0
  SHOPBUKET1_WORKTREE_DETACHED=0
  local orig="${SHOPBUKET1_WORKTREE_ORIG_REF:-}"
  [[ "$orig" =~ ^[A-Za-z0-9._/-]+$ ]] || return 0
  if [[ -n "$(git -C "$dir" status --porcelain 2>/dev/null)" ]]; then
    log "Worktree is dirty — leaving checkout on the deployed commit, refusing to discard local files"
    return 0
  fi
  if git -C "$dir" rev-parse --verify --quiet "refs/heads/${orig}" >/dev/null; then
    if git -C "$dir" checkout "$orig" >/dev/null 2>&1; then
      log "Worktree restored to branch ${orig}"
    else
      log "WARN: could not restore branch ${orig} — checkout stays on the deployed commit"
    fi
  elif git -C "$dir" checkout --detach "$orig" >/dev/null 2>&1; then
    log "Worktree restored to ${orig} (was detached before this deploy)"
  else
    log "WARN: could not restore ${orig} — checkout stays on the deployed commit"
  fi
}

urlencode() {
  local raw="$1"
  local length=${#raw}
  local i c
  for ((i = 0; i < length; i++)); do
    c="${raw:i:1}"
    case "$c" in
      [a-zA-Z0-9.~_-]) printf '%s' "$c" ;;
      *) printf '%%%02X' "'$c" ;;
    esac
  done
}

ensure_database_url() {
  if [[ -n "${DATABASE_URL:-}" ]]; then
    if [[ "$DATABASE_URL" != *"@postgres:"* && "$DATABASE_URL" != *"@postgres/"* ]]; then
      die "DATABASE_URL must use Docker hostname 'postgres' in production (got host that is not postgres)"
    fi
    return 0
  fi
  [[ -n "${POSTGRES_USER:-}" ]] || die "POSTGRES_USER is required"
  [[ -n "${POSTGRES_PASSWORD:-}" ]] || die "POSTGRES_PASSWORD is required"
  [[ -n "${POSTGRES_DB:-}" ]] || die "POSTGRES_DB is required"
  local enc
  enc="$(urlencode "$POSTGRES_PASSWORD")"
  export DATABASE_URL="postgresql://${POSTGRES_USER}:${enc}@postgres:5432/${POSTGRES_DB}?schema=public"
}

validate_production_env() {
  load_env_file "$SHOPBUKET1_ENV_FILE"
  ensure_database_url

  # shellcheck source=nginx.sh
  source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/nginx.sh"

  [[ "${NODE_ENV:-}" == "production" ]] || die "NODE_ENV must be production"
  [[ -n "${NEXT_PUBLIC_SITE_URL:-}" ]] || die "NEXT_PUBLIC_SITE_URL is required"
  [[ "${NEXT_PUBLIC_SITE_URL}" == https://* ]] || log "WARN: NEXT_PUBLIC_SITE_URL is not https:// — OK only before TLS is ready"

  assert_storefront_domain_settings
  local public_domain
  public_domain="$(resolve_required_storefront_domain)"
  assert_valid_public_domain "$public_domain"
  if [[ "${NEXT_PUBLIC_SITE_URL}" == *"YOUR_DOMAIN"* ]] \
    || [[ "${CORS_ORIGINS:-}" == *"YOUR_DOMAIN"* ]]; then
    die "NEXT_PUBLIC_SITE_URL / CORS_ORIGINS still contain YOUR_DOMAIN placeholder"
  fi
  if [[ "${CORS_ORIGINS:-}" == *"shop.nasytko.ru"* ]]; then
    die "CORS_ORIGINS still references retired shop.nasytko.ru — set CORS_ORIGINS=https://${SHOPBUKET1_CANONICAL_PUBLIC_HOST}"
  fi

  [[ -n "${POSTGRES_USER:-}" ]] || die "POSTGRES_USER is required"
  [[ -n "${POSTGRES_PASSWORD:-}" ]] || die "POSTGRES_PASSWORD is required"
  [[ -n "${POSTGRES_DB:-}" ]] || die "POSTGRES_DB is required"
  [[ -n "${DATABASE_URL:-}" ]] || die "DATABASE_URL is required"
  [[ -n "${CORS_ORIGINS:-}" ]] || die "CORS_ORIGINS is required"
  [[ "${CORS_ORIGINS}" != *"*"* ]] || die "CORS_ORIGINS must not contain *"
  [[ "${TRUST_PROXY:-}" == "true" || "${TRUST_PROXY:-}" == "1" ]] || die "TRUST_PROXY must be true behind Nginx"
  # ALLOW_INSECURE_ADMIN_COOKIE exists for the local Playwright harness (http on
  # 127.0.0.1). On a real host it drops Secure from the admin session cookie, so
  # the production path refuses it instead of only logging about it at boot.
  case "$(printf '%s' "${ALLOW_INSECURE_ADMIN_COOKIE:-}" | tr '[:upper:]' '[:lower:]')" in
    ''|false|0|no|off) ;;
    *) die "ALLOW_INSECURE_ADMIN_COOKIE must be unset or false in production — the admin cookie would be issued without Secure" ;;
  esac
  [[ -n "${SESSION_HMAC_SECRET:-}" ]] || die "SESSION_HMAC_SECRET is required"
  [[ "${#SESSION_HMAC_SECRET}" -ge 32 ]] || die "SESSION_HMAC_SECRET must be ≥32 chars"
  [[ "$SESSION_HMAC_SECRET" != *"dev-only"* && "$SESSION_HMAC_SECRET" != *"change-me"* ]] \
    || die "SESSION_HMAC_SECRET looks like a placeholder"
  [[ -n "${ORDER_RECOVERY_ENCRYPTION_KEY:-}" ]] || die "ORDER_RECOVERY_ENCRYPTION_KEY is required"
  local key_bytes
  key_bytes="$(printf '%s' "$ORDER_RECOVERY_ENCRYPTION_KEY" | base64 -d 2>/dev/null | wc -c | tr -d ' ')"
  [[ "$key_bytes" == "32" ]] || die "ORDER_RECOVERY_ENCRYPTION_KEY must decode to exactly 32 bytes"
  [[ "${MEDIA_STORAGE:-}" == "s3" ]] || die "MEDIA_STORAGE must be s3 in production"
  [[ -n "${S3_ENDPOINT:-}" ]] || die "S3_ENDPOINT is required"
  [[ -n "${S3_REGION:-}" ]] || die "S3_REGION is required"
  [[ -n "${S3_BUCKET:-}" ]] || die "S3_BUCKET is required"
  [[ -n "${S3_ACCESS_KEY_ID:-}" ]] || die "S3_ACCESS_KEY_ID is required"
  [[ -n "${S3_SECRET_ACCESS_KEY:-}" ]] || die "S3_SECRET_ACCESS_KEY is required"
  [[ -n "${S3_PUBLIC_BASE_URL:-}" || -n "${MEDIA_PUBLIC_BASE_URL:-}" ]] \
    || die "S3_PUBLIC_BASE_URL (or MEDIA_PUBLIC_BASE_URL) is required"
  local media_public="${S3_PUBLIC_BASE_URL:-${MEDIA_PUBLIC_BASE_URL:-}}"
  [[ "${media_public}" == https://* ]] \
    || die "S3_PUBLIC_BASE_URL / MEDIA_PUBLIC_BASE_URL must be https:// (got: ${media_public})"
  if [[ "${media_public}" == *"YOUR_PUBLIC_OBJECT_BASE"* ]] \
    || [[ "${media_public}" == *"localhost"* ]] \
    || [[ "${media_public}" == *"127.0.0.1"* ]]; then
    die "S3_PUBLIC_BASE_URL / MEDIA_PUBLIC_BASE_URL still looks like a placeholder or localhost — required for next/image remotePatterns at web image build"
  fi
}

write_release_metadata() {
  local rev="$1"
  local api_image="$2"
  local web_image="$3"
  assert_shopbuket1_owned_name "$api_image" "image"
  assert_shopbuket1_owned_name "$web_image" "image"
  mkdir -p "$SHOPBUKET1_RELEASES_DIR"
  local stamp file
  stamp="$(date -u +'%Y%m%dT%H%M%SZ')"
  file="${SHOPBUKET1_RELEASES_DIR}/${stamp}-${rev}.json"
  umask 077
  cat >"$file" <<EOF
{
  "revision": "$(printf '%s' "$rev" | sed 's/"/\\"/g')",
  "api_image": "$(printf '%s' "$api_image" | sed 's/"/\\"/g')",
  "web_image": "$(printf '%s' "$web_image" | sed 's/"/\\"/g')",
  "deployed_at": "$(date -u +'%Y-%m-%dT%H:%M:%SZ')"
}
EOF
  if [[ -f "$SHOPBUKET1_CURRENT_FILE" ]]; then
    cp -f "$SHOPBUKET1_CURRENT_FILE" "$SHOPBUKET1_PREVIOUS_FILE"
  fi
  printf '%s\n' "$file" >"$SHOPBUKET1_CURRENT_FILE"
  chmod 600 "$file" "$SHOPBUKET1_CURRENT_FILE" "$SHOPBUKET1_PREVIOUS_FILE" 2>/dev/null || true
}

read_release_file() {
  local pointer="$1"
  [[ -f "$pointer" ]] || die "No release metadata at $pointer"
  local path
  path="$(tr -d '\r\n' <"$pointer")"
  [[ -f "$path" ]] || die "Release metadata missing: $path"
  printf '%s\n' "$path"
}

json_field() {
  local file="$1" key="$2"
  sed -n "s/.*\"${key}\"[[:space:]]*:[[:space:]]*\"\\([^\"]*\\)\".*/\\1/p" "$file" | head -n1
}

# Keep newest N release metadata JSON files; never delete files pointed by current/previous.
prune_release_metadata() {
  local keep="${SHOPBUKET1_RELEASE_METADATA_KEEP:-10}"
  [[ "$keep" =~ ^[0-9]+$ ]] && [[ "$keep" -gt 0 ]] || keep=10
  # Nothing to prune yet — and pruning must never create state directories as a side effect.
  [[ -d "$SHOPBUKET1_RELEASES_DIR" ]] || return 0

  local protect=()
  local p
  for p in "$SHOPBUKET1_CURRENT_FILE" "$SHOPBUKET1_PREVIOUS_FILE"; do
    if [[ -f "$p" ]]; then
      protect+=("$(tr -d '\r\n' <"$p")")
    fi
  done

  local i=0 path
  while IFS= read -r path; do
    [[ -n "$path" && -f "$path" ]] || continue
    i=$((i + 1))
    if [[ "$i" -le "$keep" ]]; then
      continue
    fi
    local skip=0 protected
    for protected in "${protect[@]:-}"; do
      if [[ -n "$protected" && "$path" == "$protected" ]]; then
        skip=1
        break
      fi
    done
    if [[ "$skip" -eq 1 ]]; then
      log "Retention: keeping protected release metadata $path"
      continue
    fi
    retention_rm "$path" "release metadata"
  done < <(ls -1t "${SHOPBUKET1_RELEASES_DIR}"/*.json 2>/dev/null || true)
}

# Preflight reports are keyed by revision, so a normal deploy only ever rewrites one
# file. Repeated `release.sh preflight` runs accumulate ".json.superseded.<stamp>" audit
# markers and — if interrupted — ".json.tmp" partials. Both are bounded here.
# Protected: the preflight/latest pointer and any report whose revision is the current
# or previous release (require_preflight_pass / release.sh status still need them).
prune_preflight_reports() {
  local dir="$SHOPBUKET1_PREFLIGHT_DIR"
  [[ -d "$dir" ]] || return 0

  local keep="${SHOPBUKET1_PREFLIGHT_REPORTS_KEEP:-20}"
  [[ "$keep" =~ ^[0-9]+$ ]] && [[ "$keep" -gt 0 ]] || keep=20

  local protect=()
  local p meta rev path report protected
  if [[ -f "${dir}/latest" ]]; then
    protect+=("$(tr -d '\r\n' <"${dir}/latest")")
  fi
  for p in "$SHOPBUKET1_CURRENT_FILE" "$SHOPBUKET1_PREVIOUS_FILE"; do
    if [[ -f "$p" ]]; then
      meta="$(tr -d '\r\n' <"$p")"
      if [[ -n "$meta" && -f "$meta" ]]; then
        rev="$(json_field "$meta" revision)"
        if [[ "$rev" =~ ^[0-9a-f]{40}$ ]]; then
          protect+=("${dir}/${rev}.json")
        fi
      fi
    fi
  done

  local i=0 skip
  while IFS= read -r path; do
    [[ -n "$path" && -f "$path" ]] || continue
    i=$((i + 1))
    if [[ "$i" -le "$keep" ]]; then
      continue
    fi
    skip=0
    for protected in "${protect[@]:-}"; do
      if [[ -n "$protected" && "$path" == "$protected" ]]; then
        skip=1
        break
      fi
    done
    if [[ "$skip" -eq 1 ]]; then
      log "Retention: keeping protected preflight report $path"
      continue
    fi
    retention_rm "$path" "preflight report"
  done < <(ls -1t "${dir}"/*.json 2>/dev/null || true)

  # Markers whose base report is gone are pure leftovers.
  for path in "${dir}"/*.json.superseded.*; do
    [[ -f "$path" ]] || continue
    report="${path%%.superseded.*}"
    if [[ ! -f "$report" ]]; then
      retention_rm "$path" "orphaned preflight marker"
    fi
  done

  # Newest M markers per surviving report.
  local marker_keep="${SHOPBUKET1_PREFLIGHT_MARKERS_KEEP:-3}"
  [[ "$marker_keep" =~ ^[0-9]+$ ]] && [[ "$marker_keep" -gt 0 ]] || marker_keep=3
  for report in "${dir}"/*.json; do
    [[ -f "$report" ]] || continue
    i=0
    while IFS= read -r path; do
      [[ -n "$path" && -f "$path" ]] || continue
      i=$((i + 1))
      if [[ "$i" -le "$marker_keep" ]]; then
        continue
      fi
      retention_rm "$path" "old preflight marker"
    done < <(ls -1t "${report}.superseded."* 2>/dev/null || true)
  done

  # Age-gated: a rewrite in flight must never be deleted.
  while IFS= read -r path; do
    [[ -n "$path" && -f "$path" ]] || continue
    retention_rm "$path" "interrupted preflight write"
  done < <(find "$dir" -maxdepth 1 -type f -name '*.json.tmp' -mmin '+60' 2>/dev/null || true)
}

# backup.sh writes .tmp-<stamp>-<label>.dump and renames it only after the dump is
# validated. An interrupt (or a power cut) leaves the partial file behind; the age gate
# keeps a dump that another operator is producing right now.
prune_stale_tmp_dumps() {
  local dir="$SHOPBUKET1_BACKUP_DIR"
  [[ -d "$dir" ]] || return 0
  local mins="${SHOPBUKET1_TMP_DUMP_MAX_AGE_MINUTES:-180}"
  [[ "$mins" =~ ^[0-9]+$ ]] && [[ "$mins" -gt 0 ]] || mins=180
  local path
  while IFS= read -r path; do
    [[ -n "$path" && -f "$path" ]] || continue
    log "Retention: removing partial dump from an interrupted backup: $path"
    rm -f "$path" || true
  done < <(
    find "$dir" -maxdepth 1 -type f -name '.tmp-*.dump' -mmin "+${mins}" 2>/dev/null || true
  )
}

list_release_metadata() {
  mkdir -p "$SHOPBUKET1_RELEASES_DIR"
  local path rev api when
  echo "=== shopbuket1 releases (newest first) ==="
  while IFS= read -r path; do
    [[ -f "$path" ]] || continue
    rev="$(json_field "$path" revision)"
    api="$(json_field "$path" api_image)"
    when="$(json_field "$path" deployed_at)"
    printf '%s  rev=%s  api=%s  at=%s\n' "$path" "${rev:-?}" "${api:-?}" "${when:-?}"
  done < <(ls -1t "${SHOPBUKET1_RELEASES_DIR}"/*.json 2>/dev/null || true)
}
