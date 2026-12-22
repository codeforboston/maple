# Where Ask MAPLE's alerts go, and what we watch on its spending. Everything
# here only tells someone: the hard stops are the token caps (token_budgets,
# agent.tf) and Google's spend cap, set by hand. DESIGN.md, Spending, says why.
#
# One channel per entry in alert_channels (envs/<env>.tfvars), as in
# infra/gcp/monitoring.tf.
resource "google_monitoring_notification_channel" "alert" {
  for_each = var.alert_channels

  display_name = "Ask MAPLE ${each.key}"
  type         = each.value.type
  labels       = each.value.labels
}

locals {
  alert_channel_ids     = [for c in google_monitoring_notification_channel.alert : c.id]
  alert_runbook         = "More: infra/gcp/ask-maple/DESIGN.md, Spending."
  tokens_fast_threshold = floor(var.token_budgets.global / 10)
}

# --- Tokens burning fast ------------------------------------------------------
# Every Gemini token the project used in the last 24 hours, input and output:
# the chat, briefs and evals alike, since all are billed. A tenth of the
# monthly cap in one day would use the month in ten.
resource "google_monitoring_alert_policy" "tokens_fast" {
  display_name          = "Ask MAPLE: Gemini tokens over a tenth of the monthly cap in 24 hours"
  combiner              = "OR"
  severity              = "WARNING"
  notification_channels = local.alert_channel_ids

  conditions {
    display_name = "${var.chat_model} tokens, last 24 h, over ${local.tokens_fast_threshold}"

    condition_threshold {
      filter          = "metric.type = \"aiplatform.googleapis.com/publisher/online_serving/token_count\" AND resource.type = \"aiplatform.googleapis.com/PublisherModel\" AND resource.labels.model_user_id = \"${var.chat_model}\""
      comparison      = "COMPARISON_GT"
      threshold_value = local.tokens_fast_threshold
      duration        = "0s"

      # 24 hours is within alerting's 25-hour limit on alignment periods.
      aggregations {
        alignment_period     = "86400s"
        per_series_aligner   = "ALIGN_SUM"
        cross_series_reducer = "REDUCE_SUM"
      }
    }
  }

  documentation {
    mime_type = "text/markdown"
    subject   = "[${var.project_id}] Ask MAPLE is using Gemini tokens fast"
    content   = <<-EOT
      Over a tenth of the monthly cap (${var.token_budgets.global} tokens) went to ${var.chat_model} in the last 24 hours. At this rate the cap is reached within ten days, and then nobody can ask a question until the 1st. A training session can do this; a script hammering the chat looks the same. Who is asking: the `usage` table, by `user_id`, this month.

      ${local.alert_runbook}
    EOT
  }
}

# --- A cap was reached --------------------------------------------------------
# chat-agent/src/graph.ts and brief.ts write this line when the global or
# briefs cap refuses someone. One person reaching their own cap is expected
# and logs nothing.
resource "google_monitoring_alert_policy" "cap_reached" {
  display_name          = "Ask MAPLE: a monthly token cap was reached"
  combiner              = "OR"
  severity              = "ERROR"
  notification_channels = local.alert_channel_ids

  conditions {
    display_name = "\"token budget reached\" in ask-maple-agent's logs"

    condition_matched_log {
      filter = "resource.type = \"cloud_run_revision\" AND resource.labels.service_name = \"${google_cloud_run_v2_service.agent.name}\" AND textPayload:\"token budget reached\""
    }
  }

  alert_strategy {
    notification_rate_limit {
      period = "3600s"
    }
    auto_close = "86400s"
  }

  documentation {
    mime_type = "text/markdown"
    subject   = "[${var.project_id}] Ask MAPLE reached a monthly token cap"
    content   = <<-EOT
      `token budget reached: global` means everyone is refused until the 1st; `briefs` means no new research briefs (cached ones still show). To reopen it, raise `token_budgets` in the environment's tfvars and apply: the service picks it up on the new revision.

      ${local.alert_runbook}
    EOT
  }
}

# --- Billing budget -----------------------------------------------------------
# Notifies at 50/90/100% of billing_budget_usd of Vertex AI spend in this
# project, and at a 100% forecast; it never stops anything. It lives on the
# billing account, so only someone with Billing Account Costs Manager there can
# apply it, and once it is in state every plan reads it there too (README,
# Permissions). Null (the default) leaves it out.

resource "google_billing_budget" "vertex" {
  count    = var.billing_budget_usd == null ? 0 : 1
  provider = google.billing

  billing_account = data.google_project.this.billing_account
  display_name    = "Ask MAPLE Vertex AI ${var.project_id}"

  budget_filter {
    projects        = ["projects/${data.google_project.this.number}"]
    services        = ["services/C7E2-9256-1C43"] # Vertex AI
    calendar_period = "MONTH"
  }

  amount {
    specified_amount {
      currency_code = "USD"
      units         = tostring(var.billing_budget_usd)
    }
  }

  threshold_rules {
    threshold_percent = 0.5
  }
  threshold_rules {
    threshold_percent = 0.9
  }
  threshold_rules {
    threshold_percent = 1.0
  }
  threshold_rules {
    threshold_percent = 1.0
    spend_basis       = "FORECASTED_SPEND"
  }

  # Billing admins get it too (default recipients stay on).
  all_updates_rule {
    monitoring_notification_channels = local.alert_channel_ids
  }
}
