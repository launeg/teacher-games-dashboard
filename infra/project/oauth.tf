# Google sign-in for teachers (OAuth 2.0 / OpenID Connect).
#
# The consent screen and the two OAuth clients are made by hand in the console (Google Auth
# Platform): Google has no API for them. See docs/DEPLOYMENT.md, "Google sign-in".
#   tgd-nonprod: local, dev, beta     tgd-prod: prod
# Client IDs are public and live in deploy/api/run/service-<stage>.yaml.
#
# Each stage gets its own secret entry, readable only by that stage's API, even though dev and
# beta hold the same (non-prod) value. Values are added outside OpenTofu, so they never
# enter state:
#   pbpaste | gcloud secrets versions add google-oauth-client-secret-<stage> --data-file=- --project=tgd-nwang

resource "google_secret_manager_secret" "oauth_client_secret" {
  for_each  = var.stages
  secret_id = "google-oauth-client-secret-${each.key}"

  replication {
    auto {}
  }

  depends_on = [google_project_service.enabled]
}

resource "google_secret_manager_secret_iam_member" "api_reads_oauth_client_secret" {
  for_each  = var.stages
  secret_id = google_secret_manager_secret.oauth_client_secret[each.key].id
  role      = "roles/secretmanager.secretAccessor"
  member    = "serviceAccount:${google_service_account.api_runtime[each.key].email}"
}
