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

# The caps stop the chat at about $46 a month; the billing budget, just over
# that, only alerts (variables.tf says who can apply it).
token_budgets      = { per_user = 1000000, global = 20000000, briefs = 2000000 }
billing_budget_usd = 50
