# Partial backend configuration — the bucket/prefix come from
# envs/<env>.gcs.tfbackend at init time:
#   terraform -chdir=infra/gcp/ask-maple init -backend-config=envs/dev.gcs.tfbackend
terraform {
  backend "gcs" {}
}
