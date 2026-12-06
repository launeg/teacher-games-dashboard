# Where `gcloud deploy releases create` uploads each release's config (deploy/ as a tarball).
# We own this bucket instead of letting gcloud create a default one, because:
#  - with the default bucket, gcloud lists every bucket in the project (an ownership check),
#    which needs a project-wide permission; with an explicit bucket it doesn't.
#  - the default bucket is named after the pipeline's internal ID, so recreating the pipeline
#    would silently move it to a bucket nobody has granted access to.
#  - we can expire old uploads. Releases are rendered when they're created, so a release
#    doesn't need its source after that.
resource "google_storage_bucket" "release_source" {
  name     = "${var.project_id}-release-source"
  location = var.region

  uniform_bucket_level_access = true
  public_access_prevention    = "enforced"

  lifecycle_rule {
    condition {
      age = 30
    }
    action {
      type = "Delete"
    }
  }
}

# GitHub's identity may check the bucket exists and add objects to it. Nothing else.
# (deploy-runner reads the uploads through its clouddeploy.jobRunner role.)
resource "google_storage_bucket_iam_member" "github_deployer_release_source" {
  for_each = toset(["roles/storage.legacyBucketReader", "roles/storage.objectCreator"])
  bucket   = google_storage_bucket.release_source.name
  role     = each.value
  member   = "serviceAccount:${google_service_account.github_deployer.email}"
}
