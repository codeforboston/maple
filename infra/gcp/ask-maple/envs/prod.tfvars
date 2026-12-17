project_id = "digital-testimony-prod"

sql_instance_name     = "ask-maple"
sql_zone              = "us-central1-f"
sql_maintenance_track = "stable"

# scripts/bootstrap.sh prod says what goes here. mcpProxyV2 has called a
# maple-mcp-server in prod since July 2026, so expect at least mcp_service.
adopt = []
