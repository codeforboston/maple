project_id = "digital-testimony-dev"

# Made by hand in November 2026; adopted on the first apply (imports.tf).
sql_instance_name     = "maple-dev"
sql_zone              = "us-central1-f"
sql_maintenance_track = "canary"
adopt = [
  "sql_instance", "sql_database", "agent_account", "agent_repo", "agent_service",
  "mcp_account", "mcp_repo", "mcp_service",
]
# The adopted ask-maple-agent runs an image from before the Cloud SQL
# connector, which needs the DATABASE_URL the apply removes. So the first
# apply's revision fails to start and the apply stops at agent_service, while
# the old revision keeps serving: deploy the chat's image, then apply again.

# Dev's tables were made by the built-in postgres user. The first migration
# hands them to the owner role as that user, from this secret; once it has
# run, set false and apply, which deletes the secret. Made by hand; the apply
# adopts it.
postgres_url_secret = true

# Dev's chat is testers and evals: the caps stop it at about $11.50 a month;
# the billing budget, just over that, only alerts (variables.tf says who can
# apply it).
token_budgets      = { per_user = 1000000, global = 5000000, briefs = 1000000 }
billing_budget_usd = 12

alert_channels = {
  violet         = { type = "email", labels = { email_address = "violet@hypha.coop" } }
  matthew_victor = { type = "email", labels = { email_address = "matthewsteinvictor@gmail.com" } }
  matthew_king   = { type = "email", labels = { email_address = "matthew.king9080@gmail.com" } }
}
