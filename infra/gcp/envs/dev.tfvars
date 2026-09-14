env        = "dev"
project_id = "digital-testimony-dev"

# APPLY-ONCE: the hostname is baked into the DID document at account creation
# and is effectively immutable. Environments get sibling names under the
# parent domain — pds-dev here, pds for prod — so neither zone nests inside the
# other and the clean name stays reserved for production.
pds_hostname = "pds-dev.mapletestimony.org"

# Who may sign PLC operations with MAPLE's dev ops key (Cloud KMS). People
# only — the variable refuses service accounts.
identity_signers = ["user:violet@hypha.coop"]

# Dev is announced to the public relay on purpose: the consumer reads the
# public jetstream, which sits downstream of the relay, so this is the only
# way dev records reach the dev consumer outside the local harness. The dev
# DID is already public in PLC for the same reason. Set to "" to run dark.
pds_crawlers = "https://bsky.network"

# The service account behind the terraform-plan GitHub environment's
# GCP_SERVICE_ACCOUNT_KEY (CI.md). Read-only on the state bucket. Set it
# once that environment exists in codeforboston/maple; null = plans skipped.
ci_planner = "serviceAccount:atproto-ci-planner@digital-testimony-dev.iam.gserviceaccount.com"

# Where dev's alerts go: one person, by email. Prod's pager is prod's own
# entry, never this one (variables.tf).
alert_channels = {
  email = { type = "email", labels = { email_address = "violet@hypha.coop" } }
}
