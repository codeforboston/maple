# Secret RESOURCES only — never versions. Terraform state stores values in
# plaintext, so scripts/bootstrap.sh makes this one and its value before the
# first apply, which adopts it (imports.tf). The same value goes in the Vercel
# project's AGENT_SERVICE_TOKEN.
resource "google_secret_manager_secret" "agent_token" {
  secret_id = "ask-maple-agent-token"

  replication {
    auto {}
  }
}

# The built-in postgres user's URL, for a migration the job's own login may not
# do (migrate.tf). A person makes it and its value, then turns
# postgres_url_secret on, and the apply adopts it (imports.tf); turning it off
# deletes it. Values stay out of state, as above.
resource "google_secret_manager_secret" "postgres_url" {
  count     = var.postgres_url_secret ? 1 : 0
  secret_id = "ask-maple-database-url"

  replication {
    auto {}
  }
}
