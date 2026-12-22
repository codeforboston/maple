provider "google" {
  project = var.project_id
  region  = var.region
}

# The Budgets API takes user credentials only with a quota project
# (monitoring.tf's billing budget).
provider "google" {
  alias                 = "billing"
  user_project_override = true
  billing_project       = var.project_id
}
