# Every grant for Ask MAPLE, under infra/gcp/iam.tf's rules: *_iam_member only,
# never *_iam_binding (authoritative, it would strip the other members of these
# shared projects); editors can plan this file, only owners can apply it.

# An IAM login to the database needs both the connection (client) and the
# login itself (instanceUser).
locals {
  db_login_roles = ["roles/cloudsql.client", "roles/cloudsql.instanceUser"]
}

# The chat: Gemini and embeddings on Vertex AI, Firestore reads (IAM cannot
# narrow them to collections; every read goes through mcp-server/queries.ts),
# and the database.
resource "google_project_iam_member" "agent" {
  for_each = toset(concat(["roles/aiplatform.user", "roles/datastore.viewer"], local.db_login_roles))
  project  = var.project_id
  role     = each.value
  member   = google_service_account.agent.member
}

resource "google_secret_manager_secret_iam_member" "agent_token" {
  secret_id = google_secret_manager_secret.agent_token.secret_id
  role      = "roles/secretmanager.secretAccessor"
  member    = google_service_account.agent.member
}

# The MCP server: Firestore reads, and Vertex AI for the query embeddings of its
# vector search.
resource "google_project_iam_member" "mcp" {
  for_each = toset([
    "roles/aiplatform.user",
    "roles/datastore.viewer",
  ])
  project = var.project_id
  role    = each.value
  member  = google_service_account.mcp.member
}

data "google_project" "this" {}

locals {
  # mcpProxyV2 runs as the project's default compute service account, so this
  # lets every function and VM on that account call the MCP server too, as the
  # hand-made grant did. Narrowing it means giving mcpProxyV2 its own account.
  proxy_member = "serviceAccount:${data.google_project.this.number}-compute@developer.gserviceaccount.com"
}

# Who may call the MCP server: the chat, as itself, and the mcpProxyV2 Cloud
# Function.
resource "google_cloud_run_v2_service_iam_member" "mcp_invoker" {
  for_each = {
    agent = google_service_account.agent.member
    proxy = local.proxy_member
  }
  name     = google_cloud_run_v2_service.mcp.name
  location = var.region
  role     = "roles/run.invoker"
  member   = each.value
}

# The migration job and the manual logins reach the database with IAM.
resource "google_project_iam_member" "migrate" {
  for_each = toset(local.db_login_roles)
  project  = var.project_id
  role     = each.value
  member   = google_service_account.migrate.member
}

resource "google_project_iam_member" "manual_login" {
  for_each = {
    for pair in setproduct(var.db_manual_logins, local.db_login_roles) :
    "${pair[0]} ${pair[1]}" => { email = pair[0], role = pair[1] }
  }
  project = var.project_id
  role    = each.value.role
  member  = "user:${each.value.email}"
}

resource "google_secret_manager_secret_iam_member" "migrate_postgres_url" {
  for_each  = toset(google_secret_manager_secret.postgres_url[*].secret_id)
  secret_id = each.value
  role      = "roles/secretmanager.secretAccessor"
  member    = google_service_account.migrate.member
}

# The retention schedule may run its job and nothing else (expire.tf).
resource "google_cloud_run_v2_job_iam_member" "expire_scheduler" {
  name     = google_cloud_run_v2_job.expire.name
  location = var.region
  role     = "roles/run.invoker"
  member   = google_service_account.expire_scheduler.member
}
