# Email alerts (to billing admins) at $1, $5 and $10 of actual monthly spend.
resource "google_billing_budget" "monthly" {
  billing_account = var.billing_account
  display_name    = "tgd"

  budget_filter {
    projects               = ["projects/${local.project_number}"]
    calendar_period        = "MONTH"
    credit_types_treatment = "INCLUDE_ALL_CREDITS"
  }

  amount {
    specified_amount {
      currency_code = "USD"
      units         = "10"
    }
  }

  dynamic "threshold_rules" {
    for_each = [0.1, 0.5, 1.0]
    content {
      threshold_percent = threshold_rules.value
      spend_basis       = "CURRENT_SPEND"
    }
  }
}
