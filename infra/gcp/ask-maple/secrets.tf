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

# The built-in postgres user's URL, made by hand on dev before this root, which
# the chat used to log in with. Kept only while postgres_url_secret is on, for
# the migration job (migrate.tf); turning it off deletes it. Values stay out of
# state, as above.
resource "google_secret_manager_secret" "postgres_url" {
  count     = var.postgres_url_secret ? 1 : 0
  secret_id = "ask-maple-database-url"

  replication {
    auto {}
  }
}
