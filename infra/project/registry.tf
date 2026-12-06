# Docker images, one per commit. Only the 10 newest are kept so storage stays in the free tier.
resource "google_artifact_registry_repository" "images" {
  repository_id = "tgd"
  location      = var.region
  format        = "DOCKER"

  cleanup_policy_dry_run = false
  cleanup_policies {
    id     = "keep-recent"
    action = "KEEP"
    most_recent_versions {
      keep_count = 10
    }
  }
  cleanup_policies {
    id     = "delete-rest"
    action = "DELETE"
    condition {
      tag_state = "ANY"
    }
  }
}

# deploy-runner must be able to read the image it deploys.
resource "google_artifact_registry_repository_iam_member" "deploy_runner_reads_images" {
  repository = google_artifact_registry_repository.images.name
  location   = google_artifact_registry_repository.images.location
  role       = "roles/artifactregistry.reader"
  member     = "serviceAccount:${google_service_account.deploy_runner.email}"
}
