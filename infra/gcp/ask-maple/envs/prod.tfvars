project_id = "digital-testimony-prod"

sql_instance_name     = "ask-maple"
sql_zone              = "us-central1-f"
sql_maintenance_track = "stable"

# scripts/bootstrap.sh prod says what goes here. mcpProxyV2 has called a
# maple-mcp-server in prod since July 2026, so expect at least mcp_service.
adopt = []

# Where prod's alerts go: one channel per person.
alert_channels = {
  violet         = { type = "email", labels = { email_address = "violet@hypha.coop" } }
  matthew_victor = { type = "email", labels = { email_address = "matthewsteinvictor@gmail.com" } }
  matthew_king   = { type = "email", labels = { email_address = "matthew.king9080@gmail.com" } }
}

# token_budgets: the defaults (variables.tf), a $50 month; the budget alerts
# on the same $50 (variables.tf says who can apply it).
billing_budget_usd = 50
