#!/usr/bin/env bash
# The live tier: MAPLE's whole identity sequence, then the custody scenarios,
# against a real PLC directory and an invite-only PDS.
#
#   yarn test:live [drift|recovery|pds-key-rejected|all]
#
# `yarn test` proves how operations are built and how the plan diff reads. It
# cannot prove what a PLC does with them -- that a stale document makes plan
# fail, or that the recovery key really does override the ops key -- nor what
# the PDS does with a DID it did not mint. Those are assertions about other
# servers' behaviour, so they need them.
#
# Everything here is scratch: a per-run identity on a throwaway directory and
# PDS, every key and password generated into .live-state and thrown away with
# it. Nothing reaches plc.directory and nothing outlives the run.
#
# KEEP=1 leaves the stack and the state up to poke at.

set -euo pipefail
cd "$(dirname "$0")"

LIVE_DIR=$(pwd)
PKG_DIR=$(cd ../.. && pwd)
STATE="$LIVE_DIR/.live-state"
SPEC="$STATE/spec.json"
OPS_KEY="$STATE/ops.key"
RECOVERY_KEY="$STATE/recovery.key"
PASSWORD_FILE="$STATE/account.password"
ADMIN_PASSWORD_FILE="$STATE/admin.password"

PLC_PORT=${PLC_PORT:-2592}
PDS_PORT=${PDS_PORT:-2593}
PLC_URL=http://localhost:$PLC_PORT
PDS_URL=http://localhost:$PDS_PORT
# One label under the PDS's handle domain (.test here), the same shape as
# dev's maple.pds-dev.mapletestimony.org; the PDS refuses more than one.
HANDLE=maple.test
export PLC_PORT PDS_PORT

say() { printf '\n\033[1m==> %s\033[0m\n' "$*"; }
fail() { printf '\n\033[31mFAIL: %s\033[0m\n' "$*" >&2; exit 1; }
pass() { printf '\n\033[32mPASS: %s\033[0m\n' "$*"; }

# The repo root is pinned to node 20; this package is node >= 22.15. Find a 22+
# without requiring the caller's shell to have one selected.
node22() {
  local n
  for n in "$HOME/.nvm/versions/node"/v2[2-9]*/bin/node; do
    [ -x "$n" ] && { echo "$n"; return; }
  done
  echo node
}
NODE=${NODE:-$(node22)}

# Run from the package directory so `--import tsx` resolves out of its own
# node_modules.
identity() { ( cd "$PKG_DIR" && "$NODE" --import tsx src/cli.ts "$@" ); }

dc() { docker compose -f "$LIVE_DIR/compose.yml" "$@"; }

json() { python3 -c "import json,sys; d=json.load(sys.stdin); print($1)"; }

# MAPLE's account through the PDS's own API, as the publisher will reach it.
# The password goes on stdin, never on a command line.
session_jwt() {
  python3 -c 'import json,sys; print(json.dumps({"identifier": sys.argv[1], "password": open(sys.argv[2]).read().strip()}))' \
    "$HANDLE" "$PASSWORD_FILE" |
    curl -fsS -X POST -H 'content-type: application/json' --data-binary @- \
      "$PDS_URL/xrpc/com.atproto.server.createSession" | json 'd["accessJwt"]'
}
# One field of getRepoStatus: `active` for a hosted repo, `error` otherwise.
repo_status() {
  curl -sS "$PDS_URL/xrpc/com.atproto.sync.getRepoStatus?did=$DID" | json "d.get('$1')"
}
# The document names the signing key the PDS signs the repo with.
assert_signing_key() {
  local want got
  want=$(curl -fsS -H "authorization: Bearer $(session_jwt)" \
    "$PDS_URL/xrpc/com.atproto.identity.getRecommendedDidCredentials" |
    json 'd["verificationMethods"]["atproto"]')
  got=$(curl -fsS "$PLC_URL/$DID/data" | json 'd["verificationMethods"]["atproto"]')
  [ "$got" = "$want" ] || fail "the document's signing key is $got; the PDS signs with $want"
}

# The PDS's local credentials, read back from compose.yml: its one definition.
{ read -r PDS_ADMIN_PASSWORD; read -r PDS_ROTATION_KEY_HEX; } < <(dc config --format json |
  json "'\\n'.join(d['services']['pds']['environment'][k] for k in ('PDS_ADMIN_PASSWORD', 'PDS_PLC_ROTATION_KEY_K256_PRIVATE_KEY_HEX'))")

cleanup() {
  [ -n "${KEEP:-}" ] && { say "KEEP=1: $PLC_URL, $PDS_URL and $STATE left up"; return; }
  dc down -v >/dev/null 2>&1 || true
  rm -rf "$STATE"
}
trap cleanup EXIT

say "PLC on $PLC_URL and PDS on $PDS_URL (a cold run builds the PLC from the pinned commit -- minutes)"
dc up -d --wait

# --wait has the containers' own healthchecks pass; these prove the host
# reaches the same servers, which is where the tool runs.
for url in "$PLC_URL/_health" "$PDS_URL/xrpc/_health"; do
  curl -fsS --max-time 3 "$url" >/dev/null || fail "$url is not reachable from the host"
done

# Without this, every assertion below could pass on a PDS that would never
# have asked MAPLE's account for an invite, which dev does.
[ "$(curl -fsS "$PDS_URL/xrpc/com.atproto.server.describeServer" | json 'd.get("inviteCodeRequired")')" = "True" ] ||
  fail "the PDS does not require invites, so this run cannot stand in for dev"

say "a scratch spec: the shape of infra/identity/dev.json before the rollout"
rm -rf "$STATE"
mkdir -p "$STATE"
chmod 700 "$STATE"
printf '%s\n' "$PDS_ADMIN_PASSWORD" > "$ADMIN_PASSWORD_FILE"

# Files where dev has a person's password manager and Cloud KMS. Two rotation
# keys in priority order, exactly as ADR 0002 describes: the first can nullify
# anything the second does.
RECOVERY_DIDKEY=$(identity keygen --out "$RECOVERY_KEY")
identity keygen --out "$OPS_KEY" >/dev/null
cat > "$SPEC" <<SPECJSON
{
  "did": "",
  "handle": "$HANDLE",
  "pdsEndpoint": "$PDS_URL",
  "plcUrl": "$PLC_URL",
  "rotationKeys": []
}
SPECJSON

say "plan on a did the directory has never seen"
# How the directory says "unknown" is its own business; plan must read it as
# absent, not as an error.
json 'd.update(did="did:plc:kf6ry3mhqpolvz2unqhnfk4l", rotationKeys=["'"$RECOVERY_DIDKEY"'"]) or json.dumps(d)' \
  < "$SPEC" > "$STATE/absent.json"
case "$(identity plan --spec "$STATE/absent.json" 2>&1)" in
  *"does not know this did"*) ;;
  *) fail "plan did not report the unknown did as absent" ;;
esac
pass "absent, from the directory's own 404"

# The README's command, with files for the secrets and --yes for the prompt.
up() {
  identity up --spec "$SPEC" --key-file "$OPS_KEY" --password-file "$PASSWORD_FILE" \
    --admin-password-file "$ADMIN_PASSWORD_FILE" --yes "$@"
}

say "a run that stops after genesis: the PDS refuses the email"
if out=$(up --recovery-key "$RECOVERY_DIDKEY" --email not-an-email 2>&1); then
  fail "up succeeded with an email the PDS refuses"
fi
case "$out" in
  *"email address is not supported"*) ;;
  *) fail "up failed, but not on the email: $out" ;;
esac
DID=$(json 'd["did"]' < "$SPEC")
[ -n "$DID" ] || fail "up stopped before genesis, so this run proves nothing about resuming"
[ "$(repo_status error)" = "RepoNotFound" ] ||
  fail "the PDS has an account for $DID after a failed createAccount"
pass "minted $DID; the PDS has no account for it"

say "up again finishes it, from a temporary signing key it has never seen"
[ "$(up --email maple@live.test)" = "$DID" ] || fail "the resumed up reports a different DID"
[ "$(repo_status active)" = "True" ] || fail "$DID is not active on the PDS"
identity plan --spec "$SPEC" >/dev/null || fail "the document does not match the spec after up"
assert_signing_key
pass "$DID is active, its document names exactly the spec's keys and the PDS's signing key"

say "a third up has nothing to do"
before=$(cat "$PASSWORD_FILE")
out=$(up 2>&1 >/dev/null)
case "$out" in
  *"nothing to do"*) ;;
  *) fail "up on a finished identity did something: $out" ;;
esac
[ "$(cat "$PASSWORD_FILE")" = "$before" ] || fail "up replaced the account's password"
pass "nothing to do, and the password is unchanged"

say "a deactivated account: up brings it back"
curl -fsS -X POST -H "authorization: Bearer $(session_jwt)" -H 'content-type: application/json' \
  -d '{}' "$PDS_URL/xrpc/com.atproto.server.deactivateAccount" >/dev/null
[ "$(repo_status active)" = "False" ] || fail "deactivateAccount did not take"
up >/dev/null 2>&1 || fail "up could not reactivate the account"
[ "$(repo_status active)" = "True" ] || fail "$DID is still deactivated after up"
identity plan --spec "$SPEC" >/dev/null || fail "reactivation left the document off the spec"
pass "reactivated, and the document is back to exactly the spec"

export PLC_URL SPEC DID OPS_KEY RECOVERY_KEY PDS_ROTATION_KEY_HEX
# shellcheck source=scenarios.sh
. "$LIVE_DIR/scenarios.sh"

case "${1:-all}" in
  drift) scenario_drift ;;
  recovery) scenario_recovery ;;
  pds-key-rejected) scenario_pds_key_rejected ;;
  all)
    scenario_drift
    scenario_recovery
    scenario_pds_key_rejected
    ;;
  *) fail "unknown scenario: $1 (drift|recovery|pds-key-rejected|all)" ;;
esac

say "the PDS's signing key survives apply and nullify"
# The spec does not own the signing key, so every operation has to carry the
# document's forward. After a recovery, up re-adopts the PDS's if it must.
up >/dev/null 2>&1 || fail "up after the scenarios failed"
assert_signing_key
pass "the document still names the PDS's signing key"

say "live identity sequence and scenarios passed"
