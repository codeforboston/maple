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
  aiplatform.googleapis.com --project="$project"

# The chat service reads it when the apply makes the service, so it needs a
# value first; the apply adopts the secret (imports.tf). The value stays out of
# Terraform's state.
secret=ask-maple-agent-token
echo "== $secret in $project"
if ! gcloud secrets describe "$secret" --project="$project" >/dev/null 2>&1; then
  gcloud secrets create "$secret" --replication-policy=automatic --project="$project"
fi
if [ -z "$(gcloud secrets versions list "$secret" --filter=state=enabled --limit=1 --format='value(name)' --project="$project")" ]; then
  openssl rand -hex 32 | gcloud secrets versions add "$secret" --data-file=- --project="$project"
fi
echo "bootstrapped $env. Next: terraform -chdir=infra/gcp/ask-maple init -backend-config=envs/$env.gcs.tfbackend"
