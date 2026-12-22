# The chat's Postgres: conversations, LangGraph checkpoints, memories and usage
# counts. Bills and testimony stay in Firestore.
#
# Reachable only through Google's Cloud SQL connector or proxy
# (connector_enforcement), which checks the caller's IAM permission and
# encrypts the connection; no authorized networks. The chat logs in with IAM as
# its service account, so there is no database password to keep.
resource "google_sql_database_instance" "chat" {
  name             = var.sql_instance_name
  database_version = "POSTGRES_18"
  region           = var.region

  settings {
    tier              = var.sql_tier
    edition           = "ENTERPRISE"
    availability_type = "ZONAL"
    disk_type         = "PD_SSD"
    disk_autoresize   = true

    deletion_protection_enabled = true
    connector_enforcement       = "REQUIRED"
    # Should the instance ever be deleted anyway: keep its backups, and take a
    # last one first.
    retain_backups_on_delete    = true
    enable_dataplex_integration = true

    final_backup_config {
      enabled        = true
      retention_days = 30
    }

    location_preference {
      zone = var.sql_zone
    }

    ip_configuration {
      ipv4_enabled = true
      ssl_mode     = "ENCRYPTED_ONLY"
    }

    database_flags {
      name  = "cloudsql.iam_authentication"
      value = "on"
    }

    backup_configuration {
      enabled                        = true
      start_time                     = "19:00"
      location                       = "us"
      point_in_time_recovery_enabled = true
      transaction_log_retention_days = 7

      backup_retention_settings {
        retained_backups = 7
        retention_unit   = "COUNT"
      }
    }

    maintenance_window {
      day          = 7
      hour         = 0
      update_track = var.sql_maintenance_track
    }

    # Applies to the built-in postgres user, the only one with a password; it
    # is used once per environment, for the bootstrap in README.md.
    password_validation_policy {
      enable_password_policy      = true
      min_length                  = 8
      complexity                  = "COMPLEXITY_DEFAULT"
      disallow_username_substring = true
    }
  }

  lifecycle {
    prevent_destroy = true
  }
}

resource "google_sql_database" "chat" {
  name     = "ask_maple"
  instance = google_sql_database_instance.chat.name
  # Removing it from this root must never drop the chats.
  deletion_policy = "ABANDON"

  lifecycle {
    prevent_destroy = true
  }
}

# Cloud SQL names an IAM service-account user by its email without
# .gserviceaccount.com; the chat's DB_USER (agent.tf) is this name.
# How every login here reaches the database (agent.tf, migrate.tf).
locals {
  db_env = {
    CLOUDSQL_INSTANCE = google_sql_database_instance.chat.connection_name
    DB_NAME           = google_sql_database.chat.name
  }
}

resource "google_sql_user" "agent" {
  name     = trimsuffix(google_service_account.agent.email, ".gserviceaccount.com")
  instance = google_sql_database_instance.chat.name
  type     = "CLOUD_IAM_SERVICE_ACCOUNT"
}

# The migration job (migrate.tf) and the manual logins (variables.tf) log in as themselves.
# cloudsqlsuperuser lets them act as the owner role, which setup-db makes and
# which owns every table; the chat (above) gets only row access, from setup-db.
# Named as the chat's user is, above.
resource "google_sql_user" "migrate" {
  name           = trimsuffix(google_service_account.migrate.email, ".gserviceaccount.com")
  instance       = google_sql_database_instance.chat.name
  type           = "CLOUD_IAM_SERVICE_ACCOUNT"
  database_roles = ["cloudsqlsuperuser"]
}

resource "google_sql_user" "manual_login" {
  for_each       = toset(var.db_manual_logins)
  name           = each.value
  instance       = google_sql_database_instance.chat.name
  type           = "CLOUD_IAM_USER"
  database_roles = ["cloudsqlsuperuser"]
}
