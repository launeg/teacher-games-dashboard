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
    # Which workflow file, on which branch: "owner/repo/.github/workflows/x.yml@refs/heads/main".
    "attribute.workflow_ref" = "assertion.job_workflow_ref"
  }
  # Only this repo can log in at all, matched by GitHub's numeric IDs, which (unlike names)
  # can't be re-registered by someone else if the repo is renamed or deleted.
  # Which workflow may do what is decided per grant below.
  attribute_condition = "assertion.repository_id=='${var.github_repo_id}' && assertion.repository_owner_id=='${var.github_owner_id}'"

  oidc {
    issuer_uri = "https://token.actions.githubusercontent.com"
  }
}

# Only the deploy workflow, running on main (the release job after a merge), may act as
# github-deployer. Other workflow files, and any workflow on another branch, get nothing.
resource "google_service_account_iam_member" "github_repo_is_deployer" {
  service_account_id = google_service_account.github_deployer.name
  role               = "roles/iam.workloadIdentityUser"
  member             = "principalSet://iam.googleapis.com/${google_iam_workload_identity_pool.github.name}/attribute.workflow_ref/${var.github_repo}/.github/workflows/pipeline.yml@refs/heads/main"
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
