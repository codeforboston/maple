# Chat retention: chat-agent/scripts/expire.ts, from the chat's own image, as a
# Cloud Run job that Cloud Scheduler runs daily. It deletes conversations
# retention_days after their last message, with their history and memories, and
# older memories and token counts. CI points it at each new image, as it does
# the migration job; until CI's first deploy it has the placeholder image, which
# has no node, so a run fails at once.
#
# It runs as the chat's own account and login: deleting rows is all it does.
resource "google_cloud_run_v2_job" "expire" {
  name     = "ask-maple-expire"
  location = var.region

  template {
    template {
      service_account = google_service_account.agent.email
      max_retries     = 1
      timeout         = "600s"

      containers {
        image   = local.placeholder_image
        command = ["node", "dist/chat-agent/scripts/expire.js"]

        dynamic "env" {
          for_each = merge(local.db_env, {
            DB_USER        = google_sql_user.agent.name
            RETENTION_DAYS = tostring(var.retention_days)
          })
          content {
            name  = env.key
            value = env.value
          }
        }
      }
    }
  }

  # CI points the job at each new image.
  lifecycle {
    ignore_changes = [client, client_version, template[0].template[0].containers[0].image]
  }

  depends_on = [google_project_iam_member.agent]
}

# Cloud Scheduler runs the job as an account that may do nothing else.
resource "google_service_account" "expire_scheduler" {
  account_id   = "ask-maple-expire-scheduler"
  display_name = "Ask MAPLE retention schedule"
}

resource "google_cloud_scheduler_job" "expire" {
  name      = "ask-maple-expire"
  region    = var.region
  schedule  = "0 8 * * *"
  time_zone = "Etc/UTC"

  http_target {
    http_method = "POST"
    uri         = "https://run.googleapis.com/v2/projects/${var.project_id}/locations/${var.region}/jobs/${google_cloud_run_v2_job.expire.name}:run"

    oauth_token {
      service_account_email = google_service_account.expire_scheduler.email
    }
  }

  depends_on = [google_cloud_run_v2_job_iam_member.expire_scheduler]
}
