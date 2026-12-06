# Who can do what. Bindings are additive (google_*_iam_member): each one grants a single
# role to a single member and never rewrites the rest of the policy, so Google's own
# service agents and anything not listed here are left untouched.

# --- People ---

resource "google_project_iam_member" "owners" {
  for_each = toset(var.owners)
  project  = var.project_id
  role     = "roles/owner"
  member   = each.value
}

resource "google_project_iam_member" "admins" {
  for_each = toset(var.admins)
  project  = var.project_id
  role     = "roles/admin"
  member   = each.value
}

# --- Robot identities ---

# What the website itself runs as. No roles: a static site needs none.
resource "google_service_account" "web_runtime" {
  account_id   = "web-runtime"
  display_name = "Cloud Run runtime for tgd-web (no roles: static site)"
}

# What the API runs as: one account per stage, so code running in dev can never read prod's
# secrets. No project roles; each reads only its own stage's database secret (neon.tf).
resource "google_service_account" "api_runtime" {
  for_each     = var.stages
  account_id   = "api-runtime-${each.key}"
  display_name = "Cloud Run runtime for tgd-api-${each.key}"
}

# What Cloud Deploy runs as (render, deploy, verify jobs).
resource "google_service_account" "deploy_runner" {
  account_id   = "deploy-runner"
  display_name = "Cloud Deploy runner"
}

# What GitHub Actions runs as (push images, create releases). Keyless, see github_oidc.tf.
resource "google_service_account" "github_deployer" {
  account_id   = "github-deployer"
  display_name = "GitHub Actions deployer"
}

locals {
  project_roles = {
    # run.admin (not run.developer): making a service public needs run.services.setIamPolicy
    "deploy-runner/clouddeploy.jobRunner"     = { sa = google_service_account.deploy_runner.email, role = "roles/clouddeploy.jobRunner" }
    "deploy-runner/run.admin"                 = { sa = google_service_account.deploy_runner.email, role = "roles/run.admin" }
    "github-deployer/artifactregistry.writer" = { sa = google_service_account.github_deployer.email, role = "roles/artifactregistry.writer" }
    "github-deployer/clouddeploy.releaser"    = { sa = google_service_account.github_deployer.email, role = "roles/clouddeploy.releaser" }
  }
}

resource "google_project_iam_member" "robots" {
  for_each = local.project_roles
  project  = var.project_id
  role     = each.value.role
  member   = "serviceAccount:${each.value.sa}"
}

# deploy-runner may deploy services that run as the app runtime accounts, and no other account.
resource "google_service_account_iam_member" "deploy_runner_uses_runtime" {
  for_each = merge(
    { web = google_service_account.web_runtime.name },
    { for stage, sa in google_service_account.api_runtime : "api-${stage}" => sa.name },
  )
  service_account_id = each.value
  role               = "roles/iam.serviceAccountUser"
  member             = "serviceAccount:${google_service_account.deploy_runner.email}"
}

moved {
  from = google_service_account_iam_member.deploy_runner_uses_web_runtime
  to   = google_service_account_iam_member.deploy_runner_uses_runtime["web"]
}

# GitHub's identity may hand deploy jobs to deploy-runner.
resource "google_service_account_iam_member" "github_deployer_uses_deploy_runner" {
  service_account_id = google_service_account.deploy_runner.name
  role               = "roles/iam.serviceAccountUser"
  member             = "serviceAccount:${google_service_account.github_deployer.email}"
}

# The default compute service account gets Editor on the whole project when a project is
# created. Nothing runs as it (Cloud Run uses web-runtime), so make sure it has no Editor.
resource "google_project_iam_member_remove" "default_compute_not_editor" {
  project = var.project_id
  role    = "roles/editor"
  member  = "serviceAccount:${local.project_number}-compute@developer.gserviceaccount.com"
}
