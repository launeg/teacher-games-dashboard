# Unit tests for the project stack. They run against a mocked Google provider: no cloud
# credentials, nothing is created. Run with `tofu test` in infra/project.
#
# They pin down the rules that matter if someone edits the config later:
# who can do what, the promotion order, approvals, and the free-tier guardrails.

mock_provider "google" {
  mock_resource "google_clouddeploy_delivery_pipeline" {
    defaults = {
      uid = "0123456789abcdef"
    }
  }
  mock_data "google_project" {
    defaults = {
      number = "123456789"
    }
  }
}

variables {
  billing_account = "000000-000000-000000"
}

# Give the service accounts realistic emails so membership checks are meaningful.
override_resource {
  target = google_service_account.web_runtime
  values = { email = "web-runtime@tgd-nwang.iam.gserviceaccount.com", name = "projects/tgd-nwang/serviceAccounts/web-runtime@tgd-nwang.iam.gserviceaccount.com" }
}
override_resource {
  target = google_service_account.deploy_runner
  values = { email = "deploy-runner@tgd-nwang.iam.gserviceaccount.com", name = "projects/tgd-nwang/serviceAccounts/deploy-runner@tgd-nwang.iam.gserviceaccount.com" }
}
override_resource {
  target = google_service_account.github_deployer
  values = { email = "github-deployer@tgd-nwang.iam.gserviceaccount.com", name = "projects/tgd-nwang/serviceAccounts/github-deployer@tgd-nwang.iam.gserviceaccount.com" }
}

run "promotion_order_and_gates" {
  command = apply

  assert {
    condition     = [for s in google_clouddeploy_delivery_pipeline.web.serial_pipeline[0].stages : s.target_id] == ["dev", "beta", "prod"]
    error_message = "Stages must promote dev -> beta -> prod."
  }
  assert {
    condition     = google_clouddeploy_target.stage["prod"].require_approval == true
    error_message = "Prod must require a manual approval."
  }
  assert {
    condition     = !google_clouddeploy_target.stage["dev"].require_approval && !google_clouddeploy_target.stage["beta"].require_approval
    error_message = "Only prod should require approval."
  }
  assert {
    condition     = contains(google_clouddeploy_target.stage["beta"].execution_configs[0].usages, "VERIFY") && length(google_clouddeploy_delivery_pipeline.web.serial_pipeline[0].stages[1].strategy) == 1
    error_message = "Beta must run its verify (smoke test) step."
  }
  assert {
    condition     = !contains(google_clouddeploy_target.stage["dev"].execution_configs[0].usages, "VERIFY") && !contains(google_clouddeploy_target.stage["prod"].execution_configs[0].usages, "VERIFY")
    error_message = "Only beta runs verify today."
  }
}

run "stages_sort_by_order_not_name" {
  command = apply
  variables {
    stages = {
      zeta  = { order = 1, description = "first", require_approval = false, verify = false }
      alpha = { order = 2, description = "second", require_approval = true, verify = false }
    }
  }
  assert {
    condition     = [for s in google_clouddeploy_delivery_pipeline.web.serial_pipeline[0].stages : s.target_id] == ["zeta", "alpha"]
    error_message = "Pipeline order must follow each stage's `order`, not alphabetical names."
  }
}

run "least_privilege" {
  command = apply

  assert {
    condition     = alltrue([for b in google_project_iam_member.robots : !strcontains(b.member, "web-runtime")])
    error_message = "web-runtime (what the website runs as) must have no project roles."
  }
  assert {
    condition     = alltrue([for b in google_project_iam_member.robots : !contains(["roles/owner", "roles/editor", "roles/admin", "roles/iam.serviceAccountUser"], b.role)])
    error_message = "Robots must not get owner/editor/admin or project-wide serviceAccountUser."
  }
  assert {
    condition     = alltrue([for b in google_project_iam_member.robots : !startswith(b.role, "roles/storage.")])
    error_message = "No robot gets project-wide Cloud Storage roles (that would include the OpenTofu state bucket)."
  }
  assert {
    condition = (
      alltrue([for b in google_storage_bucket_iam_member.github_deployer_release_staging : endswith(b.bucket, "_clouddeploy")]) &&
      toset([for b in google_storage_bucket_iam_member.github_deployer_release_staging : b.role]) == toset(["roles/storage.legacyBucketReader", "roles/storage.objectCreator"])
    )
    error_message = "github-deployer may only read the release staging bucket and add objects to it."
  }
  assert {
    condition     = alltrue([for t in google_clouddeploy_target.stage : t.execution_configs[0].service_account == "deploy-runner@tgd-nwang.iam.gserviceaccount.com"])
    error_message = "Every stage must deploy as deploy-runner."
  }
  assert {
    condition     = alltrue([for t in google_clouddeploy_target.stage : t.deploy_parameters.runtimeServiceAccount == "web-runtime@tgd-nwang.iam.gserviceaccount.com"])
    error_message = "Every stage's services must run as web-runtime."
  }
  assert {
    condition     = google_service_account_iam_member.deploy_runner_uses_web_runtime.service_account_id == google_service_account.web_runtime.name
    error_message = "deploy-runner may act as web-runtime only (scoped, not project-wide)."
  }
}

run "github_access_is_pinned_to_the_repo" {
  command = apply

  assert {
    condition     = endswith(google_service_account_iam_member.github_repo_is_deployer.member, "/attribute.repository_ref/launeg/teacher-games-dashboard@refs/heads/main")
    error_message = "Only workflows on main may deploy."
  }

  assert {
    condition     = google_iam_workload_identity_pool_provider.github.attribute_condition == "assertion.repository=='launeg/teacher-games-dashboard'"
    error_message = "Only workflows from this repo may log in to GCP."
  }
}

run "cost_guardrails" {
  command = apply

  assert {
    condition     = one([for p in google_artifact_registry_repository.images.cleanup_policies : p.most_recent_versions[0].keep_count if p.action == "KEEP"]) == 10
    error_message = "Registry must keep only the 10 newest images (free tier)."
  }
  assert {
    condition     = google_artifact_registry_repository.images.cleanup_policy_dry_run == false
    error_message = "Registry cleanup must actually delete, not dry-run."
  }
  assert {
    condition     = [for r in google_billing_budget.monthly.threshold_rules : r.threshold_percent] == [0.1, 0.5, 1.0] && google_billing_budget.monthly.amount[0].specified_amount[0].units == "10"
    error_message = "Budget alerts must fire at $1, $5 and $10."
  }
  assert {
    condition     = alltrue([for s in google_project_service.enabled : s.disable_on_destroy == false])
    error_message = "Removing an API from the list must never switch it off."
  }
}
