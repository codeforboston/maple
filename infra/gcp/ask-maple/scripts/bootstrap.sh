#!/usr/bin/env bash
# One-time, per environment, before the first terraform apply. Idempotent.
# The state bucket is infra/gcp's (infra/gcp/scripts/bootstrap.sh makes it).
# Editor is enough. Usage: infra/gcp/ask-maple/scripts/bootstrap.sh <dev|prod>
set -euo pipefail
cd "$(dirname "$0")/.."
. ../scripts/tfvar.sh
. ../scripts/state_bucket.sh
env=${1:?usage: bootstrap.sh <dev|prod>}
project=$(tfvar "$env" project_id)

# This root keeps its state in infra/gcp's bucket; a backend repointed on one
# side only would leave this root's state where nobody looks.
bucket=$(state_bucket "envs/$env.gcs.tfbackend")
gcp_bucket=$(state_bucket "../envs/$env.gcs.tfbackend")
if [ "$bucket" != "$gcp_bucket" ]; then
  echo "bootstrap.sh: envs/$env.gcs.tfbackend names \"$bucket\" but infra/gcp's names \"$gcp_bucket\"." >&2
  exit 1
fi

echo "== APIs in $project"
gcloud services enable sqladmin.googleapis.com run.googleapis.com \
  artifactregistry.googleapis.com secretmanager.googleapis.com \
  aiplatform.googleapis.com cloudscheduler.googleapis.com --project="$project"

# The chat service reads it when the apply makes the service, so it needs a
# value first; the apply adopts the secret (imports.tf). The value stays out of
# Terraform's state. No trailing newline: HTTP strips it from the header the
# site sends, and the chat would refuse every request.
secret=ask-maple-agent-token
echo "== $secret in $project"
if ! gcloud secrets describe "$secret" --project="$project" >/dev/null 2>&1; then
  gcloud secrets create "$secret" --replication-policy=automatic --project="$project"
fi
if [ -z "$(gcloud secrets versions list "$secret" --filter=state=enabled --limit=1 --format='value(name)' --project="$project")" ]; then
  openssl rand -hex 32 | tr -d '\n' | gcloud secrets versions add "$secret" --data-file=- --project="$project"
fi
# What exists already, made by hand before this root, the apply must adopt
# rather than create, or it stops on "already exists". Each one found must be in
# adopt (imports.tf). A list prints nothing when nothing exists and fails on any
# error, which stops the script.
region=$(tfvar "$env" region)
instance=$(tfvar "$env" sql_instance_name)
echo "== resources made by hand in $project"
has() { grep -qFx "$1" <<<"$2"; }
instances=$(gcloud sql instances list --format='value(name)' --project="$project")
accounts=$(gcloud iam service-accounts list --format='value(email)' --project="$project")
repos=$(gcloud artifacts repositories list --location="$region" --format='value(name.basename())' --project="$project")
services=$(gcloud run services list --region="$region" --format='value(metadata.name)' --project="$project")
databases=""
if has "$instance" "$instances"; then
  databases=$(gcloud sql databases list --instance="$instance" --format='value(name)' --project="$project")
fi
listed=$(awk '/^adopt *=/ { f = 1 } f { print } f && /]/ { exit }' "envs/$env.tfvars")
missing=""
checked=""
# check <key> <name> <names that exist>
check() {
  checked="$checked $1"
  if has "$2" "$3" && ! grep -qF "\"$1\"" <<<"$listed"; then
    missing="$missing $1"
  fi
}
check sql_instance "$instance" "$instances"
check sql_database ask_maple "$databases"
check agent_account "ask-maple-agent@$project.iam.gserviceaccount.com" "$accounts"
check mcp_account "mcp-server@$project.iam.gserviceaccount.com" "$accounts"
check agent_repo ask-maple "$repos"
check mcp_repo maple-mcp "$repos"
check agent_service ask-maple-agent "$services"
check mcp_service maple-mcp-server "$services"
# A key imports.tf can adopt but nothing here checks would go unchecked.
adoptable=$(sed -n 's/^ *adoptable *= *\[\(.*\)\]/\1/p' imports.tf | tr -d '",')
[ -n "$adoptable" ] || { echo "bootstrap.sh: cannot read adoptable from imports.tf." >&2; exit 1; }
for key in $adoptable; do
  case "$checked " in *" $key "*) ;; *)
    echo "bootstrap.sh: imports.tf can adopt $key, which this script does not check." >&2
    exit 1
    ;;
  esac
done
if [ -n "$missing" ]; then
  echo "bootstrap.sh: $project already has these; add them to adopt in envs/$env.tfvars:$missing" >&2
  exit 1
fi

# The old chat-agent/deploy.sh let the chat read ask-maple-database-url, the
# postgres user's URL; with it the public chat could log in as postgres.
# Terraform grants by member only, so it never takes that away.
url_secret=ask-maple-database-url
agent="serviceAccount:ask-maple-agent@$project.iam.gserviceaccount.com"
if gcloud secrets describe "$url_secret" --project="$project" >/dev/null 2>&1; then
  readers=$(gcloud secrets get-iam-policy "$url_secret" --project="$project" \
    --flatten='bindings[].members' --format='value(bindings.members)')
  if has "$agent" "$readers"; then
    echo "bootstrap.sh: ask-maple-agent may read $url_secret. An owner removes it with" >&2
    echo "  gcloud secrets remove-iam-policy-binding $url_secret --member=$agent --role=roles/secretmanager.secretAccessor --project=$project" >&2
    exit 1
  fi
fi

echo "bootstrapped $env. Next: terraform -chdir=infra/gcp/ask-maple init -backend-config=envs/$env.gcs.tfbackend"
