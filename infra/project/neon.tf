# The database: Neon Postgres, one branch per stage.
#
#   production (Neon's default branch) -> prod
#   ├── beta
#   └── dev
#
# Each stage has its own role (tgd_<stage>), its own database (tgd) owned by that role, and
# its own connection string in Secret Manager (db-url-<stage>), readable only by that stage's
# API account.
#
# Passwords never enter OpenTofu state: the connection string is read through an ephemeral
# resource and written to Secret Manager through a write-only field.
#
# Student data rule: dev and beta must never be refreshed from prod ("reset from parent")
# once prod holds real data. They were branched while prod was empty.

locals {
  # Which Neon branch and compute each stage uses. prod is the project's default branch.
  db_branch_id = merge(
    { for stage, b in neon_branch.stage : stage => b.id },
    { prod = neon_project.tgd.branch.id },
  )
  db_endpoint_id = merge(
    { for stage, e in neon_endpoint.stage : stage => e.id },
    { prod = neon_project.tgd.primary_compute.id },
  )
}

resource "neon_project" "tgd" {
  name       = "tgd"
  org_id     = var.neon_org_id
  region_id  = "aws-us-east-2" # Ohio: Neon's closest region to us-central1. Can't change later.
  pg_version = 18

  # Point-in-time restore window. 6 hours is the Free plan's maximum.
  history_retention_seconds = 21600

  lifecycle {
    prevent_destroy = true
  }
}

# dev and beta: children of the default branch, each with its own small compute.
resource "neon_branch" "stage" {
  for_each   = toset([for stage in keys(var.stages) : stage if stage != "prod"])
  project_id = neon_project.tgd.id
  parent_id  = neon_project.tgd.branch.id
  name       = each.key
}

resource "neon_endpoint" "stage" {
  for_each   = neon_branch.stage
  project_id = neon_project.tgd.id
  branch_id  = each.value.id
  type       = "read_write"

  autoscaling_limit_min_cu = 0.25
  autoscaling_limit_max_cu = 1
  # Scale to zero after the plan default (5 minutes) idle.
  suspend_timeout_seconds = 0
}

# One role per stage, created after the branches exist so no branch inherits another stage's
# role (branching copies roles, passwords included). Neon creates roles through the branch's
# compute, so the computes must exist first.
resource "neon_role" "app" {
  for_each   = var.stages
  project_id = neon_project.tgd.id
  branch_id  = local.db_branch_id[each.key]
  name       = "tgd_${each.key}"

  depends_on = [neon_branch.stage, neon_endpoint.stage]
}

resource "neon_database" "app" {
  for_each   = var.stages
  project_id = neon_project.tgd.id
  branch_id  = local.db_branch_id[each.key]
  name       = "tgd"
  owner_name = neon_role.app[each.key].name
}

# Read the connection string during apply only. Note: on a fresh setup, the roles must exist
# before this can be read: `tofu apply -target=neon_role.app` first (see infra/README.md).
ephemeral "neon_connection_uri" "app" {
  for_each    = var.stages
  project_id  = neon_project.tgd.id
  branch_id   = local.db_branch_id[each.key]
  endpoint_id = local.db_endpoint_id[each.key]
  database    = neon_database.app[each.key].name
  role        = neon_role.app[each.key].name
}

resource "google_secret_manager_secret" "db_url" {
  for_each  = var.stages
  secret_id = "db-url-${each.key}"

  replication {
    auto {}
  }

  depends_on = [google_project_service.enabled]
}

resource "google_secret_manager_secret_version" "db_url" {
  for_each = var.stages
  secret   = google_secret_manager_secret.db_url[each.key].id

  # The pooled connection (PgBouncer), so many short-lived Cloud Run instances don't exhaust
  # Postgres connections. Migrations derive the direct URL from it (drop "-pooler" from the host).
  # Write-only: the value goes to Secret Manager and is never stored in OpenTofu state.
  # To rotate: reset the role's password in Neon, then bump this number.
  secret_data_wo         = ephemeral.neon_connection_uri.app[each.key].uri_pooler
  secret_data_wo_version = 1
}

# Each stage's API account reads its own stage's secret, and nothing else.
resource "google_secret_manager_secret_iam_member" "api_reads_db_url" {
  for_each  = var.stages
  secret_id = google_secret_manager_secret.db_url[each.key].id
  role      = "roles/secretmanager.secretAccessor"
  member    = "serviceAccount:${google_service_account.api_runtime[each.key].email}"
}
