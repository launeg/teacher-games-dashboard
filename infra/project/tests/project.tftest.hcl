# Unit tests for the project stack. They run against mocked Google and Neon providers: no cloud
# credentials, nothing is created. Run with `tofu test` in infra/project.
#
# Every run is plan-only: an apply would leave mock resources that the test framework must
# destroy afterwards, and prevent_destroy on the Neon project (the real database) forbids that.
#
# They pin down the rules that matter if someone edits the config later:
# who can do what, the promotion order, approvals, and the free-tier guardrails.

mock_provider "neon" {
  mock_resource "neon_project" {
    defaults = {
      id = "proj-test"
      branch = {
        id         = "br-production", name = "production", default = true, logical_size = 0, parent_id = null,
        parent_lsn = null, parent_timestamp = 0, project_id = "proj-test", protected = false
      }
      primary_compute = {
        id                  = "ep-production", branch_id = "br-production", project_id = "proj-test", name = null, host = "ep-production.test",
        host_pooler         = "ep-production-pooler.test", autoscaling_limit_min_cu = 0.25, autoscaling_limit_max_cu = 2,
        compute_provisioner = "k8s-neonvm", disabled = false, enabled_libraries = [], enabled_libraries_use_defaults = false,
        passwordless_access = false, suspend_timeout_seconds = 0, region_id = "aws-us-east-2", type = "read_write"
      }
    }
  }
}

mock_provider "google" {
  # Any service account without a specific override below gets a valid-looking identity.
  mock_resource "google_service_account" {
    defaults = {
      email = "mock-account@tgd-nwang.iam.gserviceaccount.com"
      name  = "projects/tgd-nwang/serviceAccounts/mock-account@tgd-nwang.iam.gserviceaccount.com"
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
  target = google_service_account.api_runtime["dev"]
  values = { email = "api-runtime-dev@tgd-nwang.iam.gserviceaccount.com", name = "projects/tgd-nwang/serviceAccounts/api-runtime-dev@tgd-nwang.iam.gserviceaccount.com" }
}
override_resource {
  target = google_service_account.api_runtime["beta"]
  values = { email = "api-runtime-beta@tgd-nwang.iam.gserviceaccount.com", name = "projects/tgd-nwang/serviceAccounts/api-runtime-beta@tgd-nwang.iam.gserviceaccount.com" }
}
override_resource {
  target = google_service_account.api_runtime["prod"]
  values = { email = "api-runtime-prod@tgd-nwang.iam.gserviceaccount.com", name = "projects/tgd-nwang/serviceAccounts/api-runtime-prod@tgd-nwang.iam.gserviceaccount.com" }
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
  command = plan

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
  command = plan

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
  command = plan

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

run "database_is_isolated_per_stage" {
  command = plan

  assert {
    condition     = [for k in ["dev", "beta", "prod"] : neon_role.app[k].name] == ["tgd_dev", "tgd_beta", "tgd_prod"]
    error_message = "Each stage has its own database role."
  }
  assert {
    condition     = neon_role.app["prod"].branch_id == "br-production" && neon_role.app["dev"].branch_id == neon_branch.stage["dev"].id && neon_role.app["beta"].branch_id == neon_branch.stage["beta"].id
    error_message = "prod uses Neon's default branch; dev and beta use their own branches."
  }
  assert {
    condition     = alltrue([for k, b in neon_branch.stage : b.parent_id == "br-production"]) && !contains(keys(neon_branch.stage), "prod")
    error_message = "dev and beta branch from the default branch; prod is the default branch itself."
  }
  assert {
    condition = alltrue([
      for stage in ["dev", "beta", "prod"] :
      google_secret_manager_secret_iam_member.api_reads_db_url[stage].member == "serviceAccount:${google_service_account.api_runtime[stage].email}" &&
      google_secret_manager_secret_iam_member.api_reads_db_url[stage].secret_id == google_secret_manager_secret.db_url[stage].id
    ])
    error_message = "Each stage's API account can read only its own stage's database secret."
  }
  assert {
    condition     = length(distinct([for sa in google_service_account.api_runtime : sa.account_id])) == 3
    error_message = "Each stage's API runs as its own account."
  }
  assert {
    condition     = neon_project.tgd.region_id == "aws-us-east-2" && neon_project.tgd.pg_version == 18
    error_message = "Neon: Ohio (closest to us-central1) and Postgres 18, matching compose.yaml."
  }
}

run "oauth_secret_is_isolated_per_stage" {
  command = plan

  assert {
    condition     = google_clouddeploy_target.stage["api/prod"].deploy_parameters.webOrigin == "https://tgd-web-prod-123456789.us-central1.run.app" && google_clouddeploy_target.stage["api/dev"].deploy_parameters.webOrigin == "https://tgd-web-dev-123456789.us-central1.run.app"
    error_message = "Each stage's API knows its own stage's website address (for the sign-in callback)."
  }

  assert {
    condition = alltrue([
      for stage in ["dev", "beta", "prod"] :
      google_secret_manager_secret_iam_member.api_reads_oauth_client_secret[stage].member == "serviceAccount:${google_service_account.api_runtime[stage].email}" &&
      google_secret_manager_secret.oauth_client_secret[stage].secret_id == "google-oauth-client-secret-${stage}"
    ])
    error_message = "Each stage's API account can read only its own stage's OAuth client secret."
  }
}

run "stages_sort_by_order_not_name" {
  command = plan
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
  command = plan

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
      t.deploy_parameters.runtimeServiceAccount == (startswith(k, "api/") ? google_service_account.api_runtime[split("/", k)[1]].email : "web-runtime@tgd-nwang.iam.gserviceaccount.com")
    ])
    error_message = "The website runs as web-runtime; each stage's API runs as that stage's own api-runtime-<stage>."
  }
  assert {
    condition     = toset([for b in google_service_account_iam_member.deploy_runner_uses_runtime : b.service_account_id]) == toset(concat([google_service_account.web_runtime.name], [for sa in google_service_account.api_runtime : sa.name]))
    error_message = "deploy-runner may act as the runtime accounts only (scoped, not project-wide)."
  }
}

run "github_access_is_pinned_to_the_deploy_workflow_on_main" {
  command = plan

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
  command = plan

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
