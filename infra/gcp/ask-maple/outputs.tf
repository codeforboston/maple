output "agent_url" {
  description = "The chat service's URL: CHAT_AGENT_URL in the Vercel project."
  value       = google_cloud_run_v2_service.agent.uri
}

output "mcp_url" {
  description = "The MCP server's URL."
  value       = google_cloud_run_v2_service.mcp.uri
}

output "sql_connection_name" {
  description = "The instance's connection name, for cloud-sql-proxy."
  value       = google_sql_database_instance.chat.connection_name
}

output "db_user" {
  description = "The chat's IAM database user."
  value       = google_sql_user.agent.name
}
