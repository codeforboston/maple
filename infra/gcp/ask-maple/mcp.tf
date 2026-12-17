# The MCP server: MAPLE's bill and testimony queries as a service for agents.
# Internal: Cloud Run checks every caller's Google identity, and only the chat
# and the mcpProxyV2 function may call it (iam.tf).
resource "google_service_account" "mcp" {
  account_id   = "mcp-server"
  display_name = "MAPLE MCP Server"
}

resource "google_artifact_registry_repository" "mcp" {
  repository_id = "maple-mcp"
  location      = var.region
  format        = "DOCKER"
  description   = "MAPLE MCP Server container images"
}

resource "google_cloud_run_v2_service" "mcp" {
  name     = "maple-mcp-server"
  location = var.region
  ingress  = "INGRESS_TRAFFIC_ALL"

  template {
    service_account                  = google_service_account.mcp.email
    timeout                          = "30s"
    max_instance_request_concurrency = 80

    scaling {
      min_instance_count = var.mcp_min_instances
      max_instance_count = 2
    }

    containers {
      image = local.placeholder_image

      resources {
        limits = {
          cpu    = "1"
          memory = "512Mi"
        }
        cpu_idle          = true
        startup_cpu_boost = true
      }

      env {
        name  = "FIREBASE_PROJECT_ID"
        value = var.project_id
      }
    }
  }

  # CI owns the image, as for the chat service.
  lifecycle {
    ignore_changes = [client, client_version, template[0].containers[0].image]
  }

  depends_on = [google_project_iam_member.mcp]
}
