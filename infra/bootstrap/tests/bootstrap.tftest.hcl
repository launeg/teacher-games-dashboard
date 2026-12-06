# Unit tests for the state bucket. Mocked Google provider: no credentials, nothing created.
# Plan-only: prevent_destroy on the bucket would block the test framework's cleanup after an apply.

mock_provider "google" {}

run "state_lives_in_the_infra_project" {
  command = plan

  assert {
    condition     = google_storage_bucket.state.name == "tgd-nwang-infra-tofu-state" && var.infra_project_id == "tgd-nwang-infra"
    error_message = "State must live in tgd-nwang-infra, never in a project where deploy jobs run."
  }
}

run "state_is_private_and_recoverable" {
  command = plan

  assert {
    condition     = google_storage_bucket.state.public_access_prevention == "enforced" && google_storage_bucket.state.uniform_bucket_level_access
    error_message = "The state bucket must never be public."
  }
  assert {
    condition     = one(google_storage_bucket.state.versioning).enabled
    error_message = "State must be versioned so a bad apply can be rolled back."
  }
}

run "only_people_can_touch_state" {
  command = plan

  assert {
    condition     = alltrue([for b in google_storage_bucket_iam_member.state_editors : startswith(b.member, "user:")])
    error_message = "Only people get state access. Robots (deploy-runner, github-deployer) must not."
  }
  assert {
    condition     = toset([for b in google_storage_bucket_iam_member.state_editors : b.role]) == toset(["roles/storage.objectAdmin", "roles/storage.legacyBucketReader"])
    error_message = "State editors get object read/write on this bucket only, not bucket admin."
  }
}

run "rejects_a_robot_as_state_editor" {
  command = plan
  variables {
    state_editors = ["serviceAccount:deploy-runner@tgd-nwang.iam.gserviceaccount.com"]
  }
  expect_failures = [var.state_editors]
}
