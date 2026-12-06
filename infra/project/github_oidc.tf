# Lets GitHub Actions log in to GCP without a stored key (Workload Identity Federation).
# GitHub proves "this is a workflow in launeg/teacher-games-dashboard"; nothing else is accepted.

resource "google_iam_workload_identity_pool" "github" {
  workload_identity_pool_id = "github"
  display_name              = "GitHub Actions"
}

resource "google_iam_workload_identity_pool_provider" "github" {
  workload_identity_pool_id          = google_iam_workload_identity_pool.github.workload_identity_pool_id
  workload_identity_pool_provider_id = "github"
  display_name                       = "GitHub OIDC"

  attribute_mapping = {
    "google.subject"       = "assertion.sub"
    "attribute.repository" = "assertion.repository"
    # "owner/repo@refs/heads/branch": lets a grant name both the repo and the branch.
    "attribute.repository_ref" = "assertion.repository + '@' + assertion.ref"
  }
  # Only this repo can log in at all. Which branch may do what is decided per grant below.
  attribute_condition = "assertion.repository=='${var.github_repo}'"

  oidc {
    issuer_uri = "https://token.actions.githubusercontent.com"
  }
}

# Only workflows running on main (the release job after a merge) may act as github-deployer.
# Workflows on other branches, e.g. a PR that edits pipeline.yml, get nothing.
resource "google_service_account_iam_member" "github_repo_is_deployer" {
  service_account_id = google_service_account.github_deployer.name
  role               = "roles/iam.workloadIdentityUser"
  member             = "principalSet://iam.googleapis.com/${google_iam_workload_identity_pool.github.name}/attribute.repository_ref/${var.github_repo}@refs/heads/main"
}

# The values GitHub Actions needs (repo variables GCP_WIF_PROVIDER and GCP_DEPLOYER_SA).
output "github_variables" {
  value = {
    GCP_PROJECT_ID   = var.project_id
    GCP_REGION       = var.region
    GCP_DEPLOYER_SA  = google_service_account.github_deployer.email
    GCP_WIF_PROVIDER = google_iam_workload_identity_pool_provider.github.name
  }
}
