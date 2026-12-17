# Each block imports only when its key is in adopt; scripts/bootstrap.sh finds
# which. Why: DESIGN.md (Adopting hand-made resources).
locals {
  adoptable = ["sql_instance", "sql_database", "agent_account", "agent_repo", "agent_service", "mcp_account", "mcp_repo", "mcp_service"]
  adopting  = { for key in local.adoptable : key => contains(var.adopt, key) ? toset(["adopt"]) : toset([]) }
  run_svc   = "projects/${var.project_id}/locations/${var.region}/services"
}

import {
  for_each = local.adopting["sql_instance"]
  to       = google_sql_database_instance.chat
  id       = "projects/${var.project_id}/instances/${var.sql_instance_name}"
}

import {
  for_each = local.adopting["sql_database"]
  to       = google_sql_database.chat
  id       = "projects/${var.project_id}/instances/${var.sql_instance_name}/databases/ask_maple"
}

import {
  for_each = local.adopting["agent_account"]
  to       = google_service_account.agent
  id       = "projects/${var.project_id}/serviceAccounts/ask-maple-agent@${var.project_id}.iam.gserviceaccount.com"
}

import {
  for_each = local.adopting["mcp_account"]
  to       = google_service_account.mcp
  id       = "projects/${var.project_id}/serviceAccounts/mcp-server@${var.project_id}.iam.gserviceaccount.com"
}

import {
  for_each = local.adopting["agent_repo"]
  to       = google_artifact_registry_repository.agent
  id       = "projects/${var.project_id}/locations/${var.region}/repositories/ask-maple"
}

import {
  for_each = local.adopting["mcp_repo"]
  to       = google_artifact_registry_repository.mcp
  id       = "projects/${var.project_id}/locations/${var.region}/repositories/maple-mcp"
}

import {
  for_each = local.adopting["agent_service"]
  to       = google_cloud_run_v2_service.agent
  id       = "${local.run_svc}/ask-maple-agent"
}

import {
  for_each = local.adopting["mcp_service"]
  to       = google_cloud_run_v2_service.mcp
  id       = "${local.run_svc}/maple-mcp-server"
}

# Secrets are always made outside Terraform, value first, so they are always
# imported: the token by bootstrap.sh, the postgres URL by a person.
import {
  to = google_secret_manager_secret.agent_token
  id = "projects/${var.project_id}/secrets/ask-maple-agent-token"
}

import {
  for_each = var.postgres_url_secret ? toset(["adopt"]) : toset([])
  to       = google_secret_manager_secret.postgres_url[0]
  id       = "projects/${var.project_id}/secrets/ask-maple-database-url"
}
