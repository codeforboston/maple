# The chat service. Public: the site's API routes call it with a bearer token
# (AGENT_SERVICE_TOKEN), which is the gate.

# A Cloud Run service or job cannot exist without an image, and CI can only
# deploy to one that exists. So Terraform makes each on Google's sample image and
# never sets an image again: the first CI deploy replaces it, and every one after.
locals {
  placeholder_image = "us-docker.pkg.dev/cloudrun/container/hello"
}
resource "google_service_account" "agent" {
  account_id   = "ask-maple-agent"
  display_name = "Ask MAPLE agent"
}

resource "google_artifact_registry_repository" "agent" {
  repository_id = "ask-maple"
  location      = var.region
  format        = "DOCKER"
}

resource "google_cloud_run_v2_service" "agent" {
  name     = "ask-maple-agent"
  location = var.region
  ingress  = "INGRESS_TRAFFIC_ALL"

  template {
    service_account                  = google_service_account.agent.email
    timeout                          = "300s"
    max_instance_request_concurrency = 80

    scaling {
      max_instance_count = 2
    }

    containers {
      image = local.placeholder_image

      resources {
        limits = {
          cpu    = "1000m"
          memory = "1Gi"
        }
        cpu_idle          = true
        startup_cpu_boost = true
      }

      # The embedding model and Vertex AI location are the code's defaults
      # (chat-agent/src/db.ts, graph.ts): stored memories are tied to them.
      dynamic "env" {
        for_each = merge(local.db_env, {
          FIREBASE_PROJECT_ID         = var.project_id
          CHAT_MODEL                  = var.chat_model
          MONTHLY_TOKEN_BUDGET        = tostring(var.token_budgets.per_user)
          GLOBAL_MONTHLY_TOKEN_BUDGET = tostring(var.token_budgets.global)
          BRIEF_MONTHLY_TOKEN_BUDGET  = tostring(var.token_budgets.briefs)
          DB_USER                     = google_sql_user.agent.name
        })
        content {
          name  = env.key
          value = env.value
        }
      }

      env {
        name = "AGENT_SERVICE_TOKEN"
        value_source {
          secret_key_ref {
            secret  = google_secret_manager_secret.agent_token.secret_id
            version = "latest"
          }
        }
      }
    }
  }

  # gcloud stamps client and client_version on any service it has touched; they
  # mean nothing here. CI owns the image.
  lifecycle {
    ignore_changes = [client, client_version, template[0].containers[0].image]
  }

  # A revision that cannot read its secret fails to start.
  depends_on = [
    google_secret_manager_secret_iam_member.agent_token,
    google_project_iam_member.agent,
  ]
}

resource "google_cloud_run_v2_service_iam_member" "agent_public" {
  name     = google_cloud_run_v2_service.agent.name
  location = var.region
  role     = "roles/run.invoker"
  member   = "allUsers"
}
