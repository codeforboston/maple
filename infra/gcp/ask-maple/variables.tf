variable "project_id" {
  description = "GCP project id (digital-testimony-dev / digital-testimony-prod): the one holding MAPLE's Firestore, which both services read."
  type        = string
}

variable "region" {
  description = "Region for the database, the services and their image repositories."
  type        = string
  default     = "us-central1"
}

variable "sql_instance_name" {
  description = "Cloud SQL instance name. Dev's was made by hand as maple-dev; instance names cannot change."
  type        = string
}

variable "sql_zone" {
  description = "Zone of the Cloud SQL instance (zonal, no standby)."
  type        = string
}

variable "sql_tier" {
  description = "Cloud SQL machine tier."
  type        = string
  default     = "db-g1-small"
}

variable "sql_maintenance_track" {
  description = "Cloud SQL maintenance update track: canary on dev, so it takes updates before prod; stable on prod."
  type        = string
}

variable "mcp_min_instances" {
  description = "MCP server instances kept warm. 0 until the chat searches through it (#193); then 1, so a first search after idle does not wait on a cold start."
  type        = number
  default     = 0
}

variable "chat_model" {
  description = "Gemini model id on Vertex AI for the chat (CHAT_MODEL)."
  type        = string
  default     = "gemini-3.8-flash"
}

# The defaults are prod's, for a $50 month (DESIGN.md, Spending).
variable "token_budgets" {
  description = "Monthly token caps: per user, all users together (the spend ceiling), and research briefs together (which also count toward the global cap)."
  type = object({
    per_user = number
    global   = number
    briefs   = number
  })
  default = {
    per_user = 1000000  # ~100 questions
    global   = 20000000 # ~$46, ~2,000 questions
    briefs   = 2000000  # ~100 new briefs
  }
}

variable "retention_days" {
  description = "Days the chat keeps a conversation after its last message, and a memory or a month's token count after it was written (RETENTION_DAYS, expire.tf)."
  type        = number
  default     = 90
}

variable "alert_channels" {
  description = "Where every alert policy in this root notifies, keyed by a short name: the Cloud Monitoring channel type and its labels (email: email_address; pubsub: topic; sms: number). Per environment on purpose: dev must never page whoever is on call for prod. A pager goes in as its email-integration address."
  type = map(object({
    type   = string
    labels = map(string)
  }))

  validation {
    condition     = length(var.alert_channels) > 0
    error_message = "at least one alert channel: a policy that notifies nobody looks monitored and is not."
  }

  validation {
    condition     = alltrue([for c in values(var.alert_channels) : contains(["email", "pubsub", "sms"], c.type)])
    error_message = "alert_channels types are email, pubsub or sms: the ones whose labels hold no secret, as in infra/gcp."
  }
}

variable "billing_budget_usd" {
  description = "Monthly Vertex AI billing budget for this project, in USD; it alerts, never stops. Applying it needs Billing Account Costs Manager on the project's billing account. Null leaves it out."
  type        = number
  default     = null
}

variable "adopt" {
  description = "Resources made by hand before this root existed, to import rather than create (imports.tf), by key. scripts/bootstrap.sh says which."
  type        = set(string)
  default     = []

  validation {
    condition     = alltrue([for k in var.adopt : contains(local.adoptable, k)])
    error_message = "adopt takes only these keys: ${join(", ", local.adoptable)}."
  }
}

# Nothing needs these: deploys and migrations run as the migration job. Add
# someone only when they need to look inside the database by hand, such as
# reading a conversation while debugging, and take them out when they are done.
# Without any, the way in is resetting postgres's password (README.md).
variable "db_manual_logins" {
  description = "Google accounts (email addresses) that may connect to the database by hand, as themselves, with cloudsqlsuperuser: they can read and change everything, and act as the owner role."
  type        = list(string)
  default     = []
}

variable "postgres_url_secret" {
  description = "Keep ask-maple-database-url, a postgres:// URL for the built-in postgres user, and hand it to the migration job. Only for a migration its own login has no right to do (dev's first, which takes tables postgres made); false deletes the secret."
  type        = bool
  default     = false
}
