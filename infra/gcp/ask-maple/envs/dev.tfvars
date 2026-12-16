project_id = "digital-testimony-dev"

# Made by hand in November 2026; adopted by imports.tf on the first apply.
sql_instance_name     = "maple-dev"
sql_zone              = "us-central1-f"
sql_maintenance_track = "canary"
import_existing       = true

# Dev's tables were made by the built-in postgres user. The first migration
# hands them to the owner role as that user, from this secret; once it has
# run, set false and apply, which deletes the secret.
postgres_url_secret = true
