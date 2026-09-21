# Secret RESOURCES only — never versions. Terraform state stores values in
# plaintext, so secret material is added out of band (ADR 0001):
#   gcloud secrets versions add <secret-id> --data-file=-
resource "google_secret_manager_secret" "pds" {
  for_each = toset(values(local.pds_secrets))

  secret_id = each.value
  labels    = local.labels

  replication {
    auto {}
  }
}

# MAPLE's account password on this PDS. The identity tool generates it and adds
# the version when it creates the account (services/atproto-identity), and logs
# in with it to finish setting the account up; the publisher logs in with it
# afterwards. UPPER_SNAKE, unlike the secrets above, because the publisher reads
# it through Firebase's defineSecret, which uses the name as the secret id.
resource "google_secret_manager_secret" "atp_pds_password" {
  secret_id = "ATP_PDS_PASSWORD"
  labels    = local.labels

  replication {
    auto {}
  }
}
