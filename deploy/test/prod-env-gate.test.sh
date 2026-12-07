#!/usr/bin/env bash
# Fail-closed behaviour of validate_production_env (audit B2).
# Run under Linux or Git Bash — not PowerShell.
set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
TMP="$(mktemp -d "${TMPDIR:-/tmp}/shopbuket1-prod-env.XXXXXX")"
trap 'rm -rf "$TMP"' EXIT

fail() { echo "FAIL: $*" >&2; exit 1; }
pass() { echo "PASS: $*"; }

# shellcheck source=../../deploy/lib/common.sh
source "${ROOT}/deploy/lib/common.sh"

# Non-secret fixture: 32 zero bytes in base64, only satisfies the length check.
RECOVERY_KEY="$(head -c 32 /dev/zero | base64 | tr -d '\n')"
[[ ${#RECOVERY_KEY} -ge 44 ]] || fail "base64 fixture key unavailable on this host"

write_env() {
  local file="$1"
  shift
  cat >"$file" <<EOF
NODE_ENV=production
NEXT_PUBLIC_SITE_URL=https://shopbuket1.example.test
PUBLIC_DOMAIN=shopbuket1.example.test
CORS_ORIGINS=https://shopbuket1.example.test
TRUST_PROXY=true
POSTGRES_USER=bouquet
POSTGRES_PASSWORD=shell-fixture-not-a-secret
POSTGRES_DB=shopbuket1
DATABASE_URL=postgresql://bouquet:shell-fixture-not-a-secret@postgres:5432/shopbuket1?schema=public
SESSION_HMAC_SECRET=shell-fixture-session-hmac-secret-32chars-min
ORDER_RECOVERY_ENCRYPTION_KEY=${RECOVERY_KEY}
MEDIA_STORAGE=s3
S3_ENDPOINT=https://s3.example.test
S3_REGION=auto
S3_BUCKET=shopbuket1-media
S3_ACCESS_KEY_ID=shell-fixture-access
S3_SECRET_ACCESS_KEY=shell-fixture-secret
S3_PUBLIC_BASE_URL=https://s3.example.test/shopbuket1-media
$*
EOF
}

valid_env() {
  local file="${TMP}/valid-$$.env"
  write_env "$file" "$@"
  ( SHOPBUKET1_ENV_FILE="$file" validate_production_env ) >/dev/null 2>&1
}

refused_env() {
  local needle="$1"
  shift
  local file="${TMP}/bad-$$.env"
  write_env "$file" "$@"
  local out rc=0
  out="$( ( SHOPBUKET1_ENV_FILE="$file" validate_production_env ) 2>&1 )" || rc=$?
  [[ "$rc" -ne 0 ]] || { echo "$out" >&2; fail "validate_production_env must refuse: $*"; }
  printf '%s' "$out" | grep -qi "$needle" \
    || { echo "$out" >&2; fail "refusal must mention '$needle'"; }
}

valid_env || fail "baseline production env must validate"
pass "baseline production env validates"

for value in true 1 yes on TRUE On; do
  refused_env "ALLOW_INSECURE_ADMIN_COOKIE" "ALLOW_INSECURE_ADMIN_COOKIE=${value}"
done
pass "truthy ALLOW_INSECURE_ADMIN_COOKIE values refused"

for value in "" false 0 no off FALSE; do
  valid_env "ALLOW_INSECURE_ADMIN_COOKIE=${value}" || fail "must accept ALLOW_INSECURE_ADMIN_COOKIE='${value}'"
done
pass "unset/false variants stay accepted"

refused_env "TRUST_PROXY" "TRUST_PROXY=false"
pass "TRUST_PROXY=false refused (documented deploy gate)"

refused_env "retired" \
  "NEXT_PUBLIC_SITE_URL=https://shop.nasytko.ru" \
  "PUBLIC_DOMAIN=shop.nasytko.ru" \
  "CORS_ORIGINS=https://shop.nasytko.ru"
pass "retired storefront host refused"

pass "prod env gate tests passed"
