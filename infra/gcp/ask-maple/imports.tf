# Dev's resources were made by hand and by the old chat-agent/deploy.sh before
# this root existed; import_existing (envs/dev.tfvars) adopts them on the first
# apply. Prod has none, so there it is false and the apply creates everything
# but the token secret, which bootstrap.sh makes everywhere (below). Once dev's
# state holds them, the import_existing blocks are no-ops and can go.
locals {
  adopt   = var.import_existing ? toset(["adopt"]) : toset([])
  agent   = "ask-maple-agent@${var.project_id}.iam.gserviceaccount.com"
  mcp     = "mcp-server@${var.project_id}.iam.gserviceaccount.com"
  run_svc = "projects/${var.project_id}/locations/${var.region}/services"
}

import {
  for_each = local.adopt
  to       = google_sql_database_instance.chat
  id       = "projects/${var.project_id}/instances/${var.sql_instance_name}"
}

import {
  for_each = local.adopt
  to       = google_sql_database.chat
  id       = "projects/${var.project_id}/instances/${var.sql_instance_name}/databases/ask_maple"
}

import {
  for_each = local.adopt
  to       = google_service_account.agent
  id       = "projects/${var.project_id}/serviceAccounts/${local.agent}"
}

import {
  for_each = local.adopt
  to       = google_service_account.mcp
  id       = "projects/${var.project_id}/serviceAccounts/${local.mcp}"
}

import {
  for_each = local.adopt
  to       = google_artifact_registry_repository.agent
  id       = "projects/${var.project_id}/locations/${var.region}/repositories/ask-maple"
}

import {
  for_each = local.adopt
  to       = google_artifact_registry_repository.mcp
  id       = "projects/${var.project_id}/locations/${var.region}/repositories/maple-mcp"
}

import {
  for_each = var.postgres_url_secret ? local.adopt : toset([])
  to       = google_secret_manager_secret.postgres_url[0]
  id       = "projects/${var.project_id}/secrets/ask-maple-database-url"
}

# Every environment's: bootstrap.sh makes it, with its value, before the first
# apply.
import {
  to = google_secret_manager_secret.agent_token
  id = "projects/${var.project_id}/secrets/ask-maple-agent-token"
}

import {
  for_each = local.adopt
  to       = google_cloud_run_v2_service.agent
  id       = "${local.run_svc}/ask-maple-agent"
}

import {
  for_each = local.adopt
  to       = google_cloud_run_v2_service.mcp
  id       = "${local.run_svc}/maple-mcp-server"
}

import {
  for_each = local.adopt
  to       = google_cloud_run_v2_service_iam_member.agent_public
  id       = "${local.run_svc}/ask-maple-agent roles/run.invoker allUsers"
}

import {
  for_each = local.adopt
  to       = google_cloud_run_v2_service_iam_member.mcp_invoker["proxy"]
  id       = "${local.run_svc}/maple-mcp-server roles/run.invoker ${local.proxy_member}"
}

import {
  for_each = local.adopt
  to       = google_secret_manager_secret_iam_member.agent_token
  id       = "projects/${var.project_id}/secrets/ask-maple-agent-token roles/secretmanager.secretAccessor serviceAccount:${local.agent}"
}

# The grants deploy.sh and the MCP server's hand deploy already made.
import {
  for_each = var.import_existing ? toset(["roles/aiplatform.user", "roles/datastore.viewer", "roles/cloudsql.client"]) : toset([])
  to       = google_project_iam_member.agent[each.key]
  id       = "${var.project_id} ${each.key} serviceAccount:${local.agent}"
}

import {
  for_each = var.import_existing ? toset(["roles/aiplatform.user"]) : toset([])
  to       = google_project_iam_member.mcp[each.key]
  id       = "${var.project_id} ${each.key} serviceAccount:${local.mcp}"
}
