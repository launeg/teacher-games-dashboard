# Unit tests for the project stack. They run against a mocked Google provider: no cloud
# credentials, nothing is created. Run with `tofu test` in infra/project.
#
# They pin down the rules that matter if someone edits the config later:
# who can do what, the promotion order, approvals, and the free-tier guardrails.

mock_provider "google" {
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
  target = google_service_account.api_runtime
  values = { email = "api-runtime@tgd-nwang.iam.gserviceaccount.com", name = "projects/tgd-nwang/serviceAccounts/api-runtime@tgd-nwang.iam.gserviceaccount.com" }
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
    condition     = [for s in google_clouddeploy_delivery_pipeline.app["web"].serial_pipeline[0].stages : s.target_id] == ["dev", "beta", "prod"]
    error_message = "Stages must promote dev -> beta -> prod."
  }
  assert {
    condition     = google_clouddeploy_target.stage["web/prod"].require_approval == true
    error_message = "Prod must require a manual approval."
  }
  assert {
    condition     = !google_clouddeploy_target.stage["web/dev"].require_approval && !google_clouddeploy_target.stage["web/beta"].require_approval
    error_message = "Only prod should require approval."
  }
  assert {
    condition     = contains(google_clouddeploy_target.stage["web/beta"].execution_configs[0].usages, "VERIFY") && length(google_clouddeploy_delivery_pipeline.app["web"].serial_pipeline[0].stages[1].strategy) == 1
    error_message = "Beta must run its verify (smoke test) step."
  }
  assert {
    condition     = !contains(google_clouddeploy_target.stage["web/dev"].execution_configs[0].usages, "VERIFY") && !contains(google_clouddeploy_target.stage["web/prod"].execution_configs[0].usages, "VERIFY")
    error_message = "Only beta runs verify today."
  }
}

run "api_has_its_own_pipeline_with_the_same_gates" {
  command = apply

  assert {
    condition     = [for s in google_clouddeploy_delivery_pipeline.app["api"].serial_pipeline[0].stages : s.target_id] == ["api-dev", "api-beta", "api-prod"]
    error_message = "The API promotes api-dev -> api-beta -> api-prod."
  }
  assert {
    condition     = google_clouddeploy_target.stage["api/prod"].require_approval && !google_clouddeploy_target.stage["api/dev"].require_approval
    error_message = "API prod needs approval, like the web app's."
  }
  assert {
    condition     = contains(google_clouddeploy_target.stage["api/beta"].execution_configs[0].usages, "VERIFY")
    error_message = "API beta runs its smoke test."
  }
  assert {
    condition     = [for s in google_clouddeploy_delivery_pipeline.app["web"].serial_pipeline[0].stages : s.target_id] == ["dev", "beta", "prod"]
    error_message = "The web app's targets keep their original names (their release history lives there)."
  }
}

run "website_forwards_api_calls_to_the_same_stage" {
  command = apply

  assert {
    condition = alltrue([
      for stage in ["dev", "beta", "prod"] :
      google_clouddeploy_target.stage["web/${stage}"].deploy_parameters.apiOrigin == "https://tgd-api-${stage}-123456789.us-central1.run.app"
    ])
    error_message = "Each stage's website must call that same stage's API (never dev -> prod or prod -> dev)."
  }
  assert {
    condition     = alltrue([for k, t in google_clouddeploy_target.stage : t.deploy_parameters.projectId == "tgd-nwang" if startswith(k, "api/")])
    error_message = "API targets pass the project ID (used to link logs to traces)."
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
    condition     = [for s in google_clouddeploy_delivery_pipeline.app["web"].serial_pipeline[0].stages : s.target_id] == ["zeta", "alpha"]
    error_message = "Pipeline order must follow each stage's `order`, not alphabetical names."
  }
}

run "least_privilege" {
  command = apply

  assert {
    condition     = alltrue([for b in google_project_iam_member.robots : !strcontains(b.member, "web-runtime") && !strcontains(b.member, "api-runtime")])
    error_message = "web-runtime and api-runtime (what the apps run as) must have no project roles."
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
      alltrue([for b in google_storage_bucket_iam_member.github_deployer_release_source : b.bucket == "tgd-nwang-release-source"]) &&
      toset([for b in google_storage_bucket_iam_member.github_deployer_release_source : b.role]) == toset(["roles/storage.legacyBucketReader", "roles/storage.objectCreator"])
    )
    error_message = "github-deployer may only read the release source bucket and add objects to it."
  }
  assert {
    condition     = google_project_iam_member_remove.default_compute_not_editor.role == "roles/editor" && google_project_iam_member_remove.default_compute_not_editor.member == "serviceAccount:123456789-compute@developer.gserviceaccount.com"
    error_message = "The default compute service account must not keep Editor."
  }
  assert {
    condition     = alltrue([for t in google_clouddeploy_target.stage : t.execution_configs[0].service_account == "deploy-runner@tgd-nwang.iam.gserviceaccount.com"])
    error_message = "Every stage must deploy as deploy-runner."
  }
  assert {
    condition = alltrue([
      for k, t in google_clouddeploy_target.stage :
      t.deploy_parameters.runtimeServiceAccount == (startswith(k, "api/") ? "api-runtime@tgd-nwang.iam.gserviceaccount.com" : "web-runtime@tgd-nwang.iam.gserviceaccount.com")
    ])
    error_message = "The website runs as web-runtime and the API as api-runtime, in every stage."
  }
  assert {
    condition     = toset([for b in google_service_account_iam_member.deploy_runner_uses_runtime : b.service_account_id]) == toset([google_service_account.web_runtime.name, google_service_account.api_runtime.name])
    error_message = "deploy-runner may act as the two runtime accounts only (scoped, not project-wide)."
  }
}

run "github_access_is_pinned_to_the_deploy_workflow_on_main" {
  command = apply

  assert {
    condition     = google_iam_workload_identity_pool_provider.github.attribute_condition == "assertion.repository_id=='1123870865' && assertion.repository_owner_id=='105654966'"
    error_message = "Only this repo (by numeric ID, not name) may log in to GCP."
  }
  assert {
    condition     = endswith(google_service_account_iam_member.github_repo_is_deployer.member, "/attribute.workflow_ref/launeg/teacher-games-dashboard/.github/workflows/pipeline.yml@refs/heads/main")
    error_message = "Only pipeline.yml running on main may deploy."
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
    condition     = one(one(google_storage_bucket.release_source.lifecycle_rule).condition).age == 30 && google_storage_bucket.release_source.public_access_prevention == "enforced"
    error_message = "Release uploads must expire after 30 days and never be public."
  }
  assert {
    condition     = alltrue([for s in google_project_service.enabled : s.disable_on_destroy == false])
    error_message = "Removing an API from the list must never switch it off."
  }
}

run "rejects_duplicate_stage_order" {
  command = plan
  variables {
    stages = {
      dev  = { order = 1, description = "a", require_approval = false, verify = false }
      beta = { order = 1, description = "b", require_approval = false, verify = false }
    }
  }
  expect_failures = [var.stages]
}
