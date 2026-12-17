project_id = "digital-testimony-dev"

# Made by hand in November 2026; adopted on the first apply (imports.tf).
sql_instance_name     = "maple-dev"
sql_zone              = "us-central1-f"
sql_maintenance_track = "canary"
adopt = [
  "sql_instance", "sql_database", "agent_account", "agent_repo", "agent_service",
  "mcp_account", "mcp_repo", "mcp_service",
]

# Dev's tables were made by the built-in postgres user. The first migration
# hands them to the owner role as that user, from this secret; once it has
# run, set false and apply, which deletes the secret. Made by hand; the apply
# adopts it.
postgres_url_secret = true
