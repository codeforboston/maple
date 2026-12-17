# The chat's schema migrations: chat-agent/scripts/setup-db.ts, from the chat's
# own image, as a Cloud Run job that CI points at each new image and runs before
# the service takes it. Nobody runs setup-db by hand, and the apply never runs
# it: until CI's first deploy the job has only the placeholder image (agent.tf).
#
# The job logs in with IAM as its own account, a cloudsqlsuperuser (sql.tf), and
# runs the schema as the owner role, which owns every table. What its login may
# not do it does as the user in ask-maple-database-url, while
# postgres_url_secret is on (secrets.tf); without that it fails and says why.
resource "google_service_account" "migrate" {
  account_id   = "ask-maple-migrate"
  display_name = "Ask MAPLE schema migrations"
}

resource "google_cloud_run_v2_job" "migrate" {
  name     = "ask-maple-migrate"
  location = var.region

  template {
    template {
      service_account = google_service_account.migrate.email
      max_retries     = 0
      timeout         = "600s"

      containers {
        image   = local.placeholder_image
        command = ["node", "dist/chat-agent/scripts/setup-db.js"]

        dynamic "env" {
          for_each = merge(local.db_env, {
            DB_USER       = google_sql_user.migrate.name
            DB_OWNER_ROLE = "ask_maple_owner"
            CHAT_DB_USER  = google_sql_user.agent.name
          })
          content {
            name  = env.key
            value = env.value
          }
        }

        dynamic "env" {
          for_each = google_secret_manager_secret.postgres_url
          content {
            name = "POSTGRES_URL"
            value_source {
              secret_key_ref {
                secret  = env.value.secret_id
                version = "latest"
              }
            }
          }
        }
      }
    }
  }

  # CI points the job at each new image before it runs it.
  lifecycle {
    ignore_changes = [client, client_version, template[0].template[0].containers[0].image]
  }

  depends_on = [
    google_project_iam_member.migrate,
    google_secret_manager_secret_iam_member.migrate_postgres_url,
  ]
}
