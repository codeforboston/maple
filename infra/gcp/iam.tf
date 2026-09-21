# Every IAM grant for the atproto stack, in the same root as the resources it
# grants on. Two rules:
#
# - The *_iam_member form only, NEVER *_iam_binding: binding is authoritative
#   for its role and would silently strip the other owners of these shared
#   projects.
# - Editors can PLAN this file but not APPLY it: roles/editor lacks every
#   setIamPolicy. Nothing else here depends on a grant, so an editor's apply
#   creates everything else and fails only these; an owner's apply afterwards
#   plans exactly the grants and nothing more, which is the review artifact
#   ADR 0001 asks for. Without the grants the PDS does not run: its
#   service account cannot read its secrets, write its blobs, or log.

# Secret-level (not project-level): the PDS VM reads exactly its five secrets
# at boot and nothing else.
resource "google_secret_manager_secret_iam_member" "pds_secret_access" {
  for_each  = google_secret_manager_secret.pds
  secret_id = each.value.secret_id
  role      = "roles/secretmanager.secretAccessor"
  member    = "serviceAccount:${google_service_account.pds.email}"
}

# Bucket-level: the PDS's HMAC key inherits this and reaches this one bucket
# only. objectAdmin because the PDS deletes blobs when a record that referenced
# them is deleted.
resource "google_storage_bucket_iam_member" "pds_blobs_object_admin" {
  bucket = google_storage_bucket.pds_blobs.name
  role   = "roles/storage.objectAdmin"
  member = "serviceAccount:${google_service_account.pds.email}"
}

resource "google_project_iam_member" "pds_project_roles" {
  for_each = toset(["roles/logging.logWriter", "roles/monitoring.metricWriter"])
  project  = var.project_id
  role     = each.value
  member   = "serviceAccount:${google_service_account.pds.email}"
}

# MAPLE's PLC ops key (kms.tf). Signing is granted to named PEOPLE, never to a
# service account: a grant to the PDS VM would hand it the ability to move the
# identity, which is the exact outcome ADR 0002 exists to prevent. The
# variable's validation refuses serviceAccount: members. Assert after applying
# — this must fail with PERMISSION_DENIED:
#   gcloud kms asymmetric-sign --keyring=atproto --key=identity-ops --version=1 \
#     --location=<region> --digest-algorithm=sha256 --input-file=/dev/null \
#     --signature-file=/dev/null \
#     --impersonate-service-account=atproto-pds@<project_id>.iam.gserviceaccount.com
resource "google_kms_crypto_key_iam_member" "identity_ops_signer" {
  for_each      = toset(var.identity_signers)
  crypto_key_id = google_kms_crypto_key.identity_ops.id
  role          = "roles/cloudkms.signerVerifier"
  member        = each.value
}

# Reading the PUBLIC key is how the spec's did:key is derived (pubkey --kms).
resource "google_kms_crypto_key_iam_member" "identity_ops_public_key" {
  for_each      = toset(var.identity_signers)
  crypto_key_id = google_kms_crypto_key.identity_ops.id
  role          = "roles/cloudkms.publicKeyViewer"
  member        = each.value
}

# The rest of what `identity up` touches, so the signer list is the whole of
# who can stand the identity up. It reads the PDS admin password to mint
# MAPLE's invite, and generates MAPLE's account password into
# ATP_PDS_PASSWORD: listing versions first, adding one, reading it back to log
# in. Adding, not managing: a signer cannot disable or destroy a version.
resource "google_secret_manager_secret_iam_member" "identity_signer_admin_password" {
  for_each  = toset(var.identity_signers)
  secret_id = google_secret_manager_secret.pds[local.pds_secrets.PDS_ADMIN_PASSWORD].secret_id
  role      = "roles/secretmanager.secretAccessor"
  member    = each.value
}

resource "google_secret_manager_secret_iam_member" "identity_signer_account_password" {
  for_each = {
    for pair in setproduct(var.identity_signers, [
      "roles/secretmanager.viewer",
      "roles/secretmanager.secretVersionAdder",
      "roles/secretmanager.secretAccessor",
    ]) : "${pair[0]} ${pair[1]}" => { member = pair[0], role = pair[1] }
  }
  secret_id = google_secret_manager_secret.atp_pds_password.secret_id
  role      = each.value.role
  member    = each.value.member
}

# CI plans (terraform-checks.yml) read this environment's state and the parent
# DNS zone, nothing else: `plan -refresh=false -lock=false` needs the state
# object, the workflow's bootstrap gate lists the bucket, and the data source
# in dns.tf reads the zone. Neither grant can write state or touch a resource,
# so a leaked CI key cannot apply.
resource "google_storage_bucket_iam_member" "ci_planner_state_reader" {
  count  = var.ci_planner == null ? 0 : 1
  bucket = local.state_bucket
  role   = "roles/storage.objectViewer"
  member = var.ci_planner
}

# Scoped to the parent zone itself, not the whole project: dns.tf's data
# source is all CI ever reads. Applying this one needs an owner of the PARENT
# zone's project, like the NS record itself (dns.tf).
resource "google_dns_managed_zone_iam_member" "ci_planner_parent_zone_reader" {
  count        = var.ci_planner == null ? 0 : 1
  project      = local.parent_zone.project
  managed_zone = local.parent_zone.name
  role         = "roles/dns.reader"
  member       = var.ci_planner
}
