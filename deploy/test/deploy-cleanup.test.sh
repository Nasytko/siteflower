#!/usr/bin/env bash
# Deploy cleanliness regression tests: retention of ops state, image/container leftovers,
# and git worktree restoration. No Docker daemon, no production, no network.
# Run under Linux or Git Bash — not PowerShell.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
TMP="$(mktemp -d "${TMPDIR:-/tmp}/shopbuket1-cleanup.XXXXXX")"
fail() { printf 'FAIL: %s\n' "$*" >&2; exit 1; }
pass() { printf 'PASS: %s\n' "$*"; }

# shellcheck source=../../deploy/lib/common.sh
source "${ROOT}/deploy/lib/common.sh"

SHOPBUKET1_STATE_DIR="$TMP/state"
SHOPBUKET1_RELEASES_DIR="$TMP/state/releases"
SHOPBUKET1_PREFLIGHT_DIR="$TMP/state/preflight"
SHOPBUKET1_BACKUP_DIR="$TMP/backups"
SHOPBUKET1_CURRENT_FILE="$TMP/state/current-release"
SHOPBUKET1_PREVIOUS_FILE="$TMP/state/previous-release"
mkdir -p "$SHOPBUKET1_RELEASES_DIR" "$SHOPBUKET1_PREFLIGHT_DIR" "$SHOPBUKET1_BACKUP_DIR"

sha_of() { # sha_of <letter> → deterministic 40-char pseudo-SHA
  local l="$1" out=""
  for _ in $(seq 1 40); do out+="$l"; done
  printf '%s\n' "$out"
}
REV_A="$(sha_of a)"
REV_B="$(sha_of b)"
REV_C="$(sha_of c)"
REV_D="$(sha_of d)"

# --- prune_preflight_reports: keep newest N, protect latest + release revisions ---
printf '{"revision":"%s"}\n' "$REV_A" >"${SHOPBUKET1_PREFLIGHT_DIR}/${REV_A}.json"
printf '{"revision":"%s"}\n' "$REV_B" >"${SHOPBUKET1_PREFLIGHT_DIR}/${REV_B}.json"
printf '{"revision":"%s"}\n' "$REV_C" >"${SHOPBUKET1_PREFLIGHT_DIR}/${REV_C}.json"
printf '{"revision":"%s"}\n' "$REV_D" >"${SHOPBUKET1_PREFLIGHT_DIR}/${REV_D}.json"
touch -d '9 days ago' "${SHOPBUKET1_PREFLIGHT_DIR}/${REV_A}.json"
touch -d '8 days ago' "${SHOPBUKET1_PREFLIGHT_DIR}/${REV_B}.json"
touch -d '2 days ago' "${SHOPBUKET1_PREFLIGHT_DIR}/${REV_C}.json"
touch -d '1 day ago' "${SHOPBUKET1_PREFLIGHT_DIR}/${REV_D}.json"
# latest pointer + current-release revision must survive any keep value.
printf '%s\n' "${SHOPBUKET1_PREFLIGHT_DIR}/${REV_A}.json" >"${SHOPBUKET1_PREFLIGHT_DIR}/latest"
printf '{"revision":"%s","api_image":"shopbuket1-api:%s","web_image":"shopbuket1-web:%s"}\n' \
  "$REV_B" "${REV_B:0:12}" "${REV_B:0:12}" >"${SHOPBUKET1_RELEASES_DIR}/20260101T000000Z-${REV_B}.json"
printf '%s\n' "${SHOPBUKET1_RELEASES_DIR}/20260101T000000Z-${REV_B}.json" >"$SHOPBUKET1_CURRENT_FILE"

SHOPBUKET1_PREFLIGHT_REPORTS_KEEP=1
prune_preflight_reports
for keep_rev in "$REV_A" "$REV_B" "$REV_D"; do
  [[ -f "${SHOPBUKET1_PREFLIGHT_DIR}/${keep_rev}.json" ]] \
    || fail "protected preflight report ${keep_rev:0:8} was deleted"
done
[[ ! -f "${SHOPBUKET1_PREFLIGHT_DIR}/${REV_C}.json" ]] \
  || fail "unprotected old preflight report still present"
pass "prune_preflight_reports keeps newest + protects latest/current-release"

# --- superseded markers: newest M per report, orphans dropped ---
MARKED="${SHOPBUKET1_PREFLIGHT_DIR}/${REV_D}.json"
for i in 1 2 3 4; do
  printf 'marker %s\n' "$i" >"${MARKED}.superseded.2026-12-0${i}T000000Z"
done
printf 'orphan\n' >"${SHOPBUKET1_PREFLIGHT_DIR}/${REV_C}.json.superseded.2026-12-01T000000Z"
SHOPBUKET1_PREFLIGHT_REPORTS_KEEP=20
SHOPBUKET1_PREFLIGHT_MARKERS_KEEP=2
prune_preflight_reports
left="$(ls -1 "${MARKED}.superseded."* 2>/dev/null | wc -l | tr -d ' ')"
[[ "$left" == "2" ]] || fail "expected 2 newest superseded markers, got ${left}"
[[ -f "${MARKED}.superseded.2026-12-04T000000Z" ]] || fail "newest superseded marker removed"
[[ ! -f "${MARKED}.superseded.2026-12-01T000000Z" ]] || fail "old superseded marker kept"
[[ ! -f "${SHOPBUKET1_PREFLIGHT_DIR}/${REV_C}.json.superseded.2026-12-01T000000Z" ]] \
  || fail "marker of a deleted report survived"
pass "superseded markers bounded per report + orphans removed"

# --- interrupted .json.tmp writes: aged removed, in-flight kept ---
printf 'x\n' >"${SHOPBUKET1_PREFLIGHT_DIR}/${REV_A}.json.tmp"
printf 'x\n' >"${SHOPBUKET1_PREFLIGHT_DIR}/${REV_B}.json.tmp"
touch -d '5 hours ago' "${SHOPBUKET1_PREFLIGHT_DIR}/${REV_A}.json.tmp"
prune_preflight_reports
[[ ! -f "${SHOPBUKET1_PREFLIGHT_DIR}/${REV_A}.json.tmp" ]] || fail "aged .json.tmp leftover kept"
[[ -f "${SHOPBUKET1_PREFLIGHT_DIR}/${REV_B}.json.tmp" ]] || fail "fresh .json.tmp (rewrite in flight) deleted"
rm -f "${SHOPBUKET1_PREFLIGHT_DIR}/${REV_B}.json.tmp"
pass "interrupted preflight writes are age-gated"

# --- SHOPBUKET1_DRY_RUN=1 must not delete anything ---
DRY_DIR="$TMP/dry"
mkdir -p "$DRY_DIR"
for i in 1 2 3 4 5; do
  f="${DRY_DIR}/$(printf '9%.0s' $(seq 1 35))$(printf '%05d' "$i").json"
  printf '{"revision":"x"}\n' >"$f"
  touch -d "$((i * 2)) days ago" "$f"
done
SHOPBUKET1_PREFLIGHT_DIR="$DRY_DIR"
SHOPBUKET1_PREFLIGHT_REPORTS_KEEP=1
SHOPBUKET1_DRY_RUN=1
prune_preflight_reports
dry_left="$(ls -1 "$DRY_DIR"/*.json | wc -l | tr -d ' ')"
[[ "$dry_left" == "5" ]] || fail "DRY_RUN deleted files (left=${dry_left})"
unset SHOPBUKET1_DRY_RUN
pass "retention honours SHOPBUKET1_DRY_RUN"

# --- prune_stale_tmp_dumps: partial dumps from interrupted backups ---
old_tmp="${SHOPBUKET1_BACKUP_DIR}/.tmp-20260101T000000Z-preflight.dump"
fresh_tmp="${SHOPBUKET1_BACKUP_DIR}/.tmp-20261201T000000Z-staging-pre-migrate.dump"
printf 'partial\n' >"$old_tmp"
printf 'partial\n' >"$fresh_tmp"
touch -d '5 hours ago' "$old_tmp"
prune_stale_tmp_dumps
[[ ! -f "$old_tmp" ]] || fail "aged partial dump leftover was not removed"
[[ -f "$fresh_tmp" ]] || fail "in-flight partial dump was removed"
rm -f "$fresh_tmp"
pass "prune_stale_tmp_dumps clears interrupted backups only"

# --- deploy.sh helpers (sourced without starting a deploy) ---
# shellcheck source=../../deploy.sh
source "${ROOT}/deploy.sh"
# deploy.sh installs ERR/EXIT/INT traps for the real deploy — not wanted in a unit test.
trap - ERR INT TERM
# Re-arm our own tmpdir cleanup (sourcing deploy.sh overwrote the EXIT trap).
trap 'rm -rf "$TMP"' EXIT

# --- release_protected_image_refs ---
prot="$(release_protected_image_refs)"
grep -qxF "shopbuket1-api:${REV_B:0:12}" <<<"$prot" || fail "current release image not protected"
pass "release_protected_image_refs reads current/previous metadata"

# --- prune_old_shopbuket1_images: keep newest N, never touch a rollback target ---
RM_LOG="$TMP/image-rm.log"
: >"$RM_LOG"
API_LISTING="2026-12-08 07:00:00 +0000 UTC shopbuket1-api:eeee ${REV_B:0:12}id-e4
2026-12-07 07:00:00 +0000 UTC shopbuket1-api:dddd ${REV_B:0:12}id-e3
2026-12-06 07:00:00 +0000 UTC shopbuket1-api:${REV_B:0:12} ${REV_B:0:12}id-cur
2026-12-05 07:00:00 +0000 UTC shopbuket1-api:aaaa ${REV_B:0:12}id-e1"
docker() {
  case "$1 $2" in
    "images shopbuket1-api") printf '%s\n' "$API_LISTING" ;;
    "images shopbuket1-web") printf '%s\n' '2026-12-08 07:00:00 +0000 UTC shopbuket1-web:newest w1' ;;
    "image rm") printf '%s\n' "$3" >>"$RM_LOG" ;;
    *) return 0 ;;
  esac
}
SHOPBUKET1_IMAGE_TAGS_KEEP=2
prune_old_shopbuket1_images >/dev/null 2>&1
[[ "$(grep -c . "$RM_LOG" 2>/dev/null || echo 0)" == "1" ]] \
  || fail "expected exactly one image removal, got: $(tr '\n' ' ' <"$RM_LOG")"
grep -q "${REV_B:0:12}id-cur" "$RM_LOG" && fail "removed the image current release points at"
grep -q "${REV_B:0:12}id-e1" "$RM_LOG" || fail "old unprotected image was not removed"
pass "prune_old_shopbuket1_images keeps newest N + protects rollback target"

# --- prune_dangling_shopbuket1_images: stack label is the only permission slip ---
: >"$RM_LOG"
DANGLE_LIST="sha256:owned
sha256:foreign"
docker() {
  case "$1 $2" in
    "images --filter") printf '%s\n' "$DANGLE_LIST" ;;
    "image inspect")
      if [[ "${5:-}" == "sha256:owned" ]]; then printf 'shopbuket1\n'; else printf '<no value>\n'; fi ;;
    "image rm") printf '%s\n' "$3" >>"$RM_LOG" ;;
    *) return 0 ;;
  esac
}
prune_dangling_shopbuket1_images >/dev/null 2>&1
grep -q "sha256:owned" "$RM_LOG" || fail "labelled dangling image was not removed"
grep -q "sha256:foreign" "$RM_LOG" && fail "unlabelled (possibly erpbuket1) image was removed"
pass "dangling image cleanup requires com.siteflower.stack=shopbuket1"

# --- bring_up must drop orphans (retired services / disabled worker) ---
COMPOSE_LOG="$TMP/compose.log"
: >"$COMPOSE_LOG"
compose() { printf '%s\n' "$*" >>"$COMPOSE_LOG"; }
INTEGRATION_ENABLED=false bring_up >/dev/null 2>&1
grep -q -- "--remove-orphans api web" "$COMPOSE_LOG" \
  || fail "bring_up without integrations does not pass --remove-orphans"
if grep -q "worker" "$COMPOSE_LOG"; then fail "worker started while integrations disabled"; fi
: >"$COMPOSE_LOG"
INTEGRATION_ENABLED=true INTEGRATION_MODE=SIMULATOR bring_up >/dev/null 2>&1
grep -q -- "--profile integrations up -d --force-recreate --remove-orphans api web worker" "$COMPOSE_LOG" \
  || fail "worker must start in the same --remove-orphans call, got: $(cat "$COMPOSE_LOG")"
pass "bring_up recreates with --remove-orphans (worker kept when enabled)"

# --- git worktree: a ref-pinned deploy must not leave detached HEAD ---
REPO="$TMP/repo"
git -c init.defaultBranch=main init -q "$REPO"
git -C "$REPO" -c user.email=t@example.com -c user.name=cleanup-test commit -q --allow-empty -m one
git -C "$REPO" -c user.email=t@example.com -c user.name=cleanup-test commit -q --allow-empty -m two
git -C "$REPO" branch -M main
SHOPBUKET1_WORKTREE_ORIG_REF=""
SHOPBUKET1_WORKTREE_DETACHED=0
git_worktree_remember "$REPO"
[[ "$SHOPBUKET1_WORKTREE_ORIG_REF" == "main" ]] || fail "remembered ref: ${SHOPBUKET1_WORKTREE_ORIG_REF}"
git -C "$REPO" checkout -q --detach HEAD~1
[[ "$(git -C "$REPO" rev-parse --abbrev-ref HEAD)" == "HEAD" ]] || fail "fixture not detached"
SHOPBUKET1_WORKTREE_DETACHED=1
git_worktree_restore "$REPO" >/dev/null 2>&1
[[ "$(git -C "$REPO" rev-parse --abbrev-ref HEAD)" == "main" ]] || fail "worktree stayed detached after restore"
[[ "$SHOPBUKET1_WORKTREE_DETACHED" == "0" ]] || fail "restore is not idempotent"
pass "git_worktree_restore returns the checkout to its branch"

# dirty worktree → never forced
git_worktree_remember "$REPO"
git -C "$REPO" checkout -q --detach HEAD~1
printf 'local scratch\n' >"$REPO/untracked.txt"
SHOPBUKET1_WORKTREE_DETACHED=1
git_worktree_restore "$REPO" >/dev/null 2>&1
[[ "$(git -C "$REPO" rev-parse --abbrev-ref HEAD)" == "HEAD" ]] \
  || fail "restore moved a dirty worktree — local files are not ours to discard"
pass "git_worktree_restore refuses to move a dirty worktree"

# --- ./deploy.sh cleanup is dry-run-safe and needs no Docker ---
export SHOPBUKET1_STATE_DIR SHOPBUKET1_RELEASES_DIR SHOPBUKET1_PREFLIGHT_DIR
export SHOPBUKET1_BACKUP_DIR SHOPBUKET1_CURRENT_FILE SHOPBUKET1_PREVIOUS_FILE
out="$(SHOPBUKET1_LOCK_FILE="$TMP/state/deploy.lock" bash "${ROOT}/deploy.sh" cleanup --dry-run 2>&1)" \
  || fail "deploy.sh cleanup --dry-run"
echo "$out" | grep -qi "DRY-RUN" || fail "cleanup --dry-run must announce DRY-RUN"
echo "$out" | grep -qi "no changes" || fail "cleanup --dry-run must confirm no changes"
pass "deploy.sh cleanup --dry-run runs without Docker"

pass "all deploy-cleanup unit tests passed"
