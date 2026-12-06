# The Cloud Deploy pipeline: dev -> beta -> prod. What gets deployed to each stage
# (Cloud Run services and their settings) lives in deploy/ and is applied by Cloud Deploy,
# not by OpenTofu, so the two tools never manage the same resource.

locals {
  sorted_stages = [for s in sort([for name, s in var.stages : format("%03d:%s", s.order, name)]) : split(":", s)[1]]
  deploy_bucket = "gs://${var.region}.deploy-artifacts.${var.project_id}.appspot.com"
}

resource "google_clouddeploy_target" "stage" {
  for_each = var.stages

  name             = each.key
  location         = var.region
  description      = each.value.description
  require_approval = each.value.require_approval

  run {
    location = "projects/${var.project_id}/locations/${var.region}"
  }

  # Values substituted into deploy/run/*.yaml at render time ("# from-param:").
  deploy_parameters = {
    runtimeServiceAccount = google_service_account.web_runtime.email
  }

  execution_configs {
    usages           = each.value.verify ? ["RENDER", "DEPLOY", "VERIFY"] : ["RENDER", "DEPLOY"]
    service_account  = google_service_account.deploy_runner.email
    artifact_storage = local.deploy_bucket
  }
}

resource "google_clouddeploy_delivery_pipeline" "web" {
  name        = "tgd-web"
  location    = var.region
  description = "Teacher Games Dashboard web app"

  serial_pipeline {
    dynamic "stages" {
      for_each = local.sorted_stages
      content {
        target_id = google_clouddeploy_target.stage[stages.value].name
        profiles  = [stages.value] # matching profile in deploy/skaffold.yaml

        dynamic "strategy" {
          for_each = var.stages[stages.value].verify ? [1] : []
          content {
            standard {
              verify = true
            }
          }
        }
      }
    }
  }
}
