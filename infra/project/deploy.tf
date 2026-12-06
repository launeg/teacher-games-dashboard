# Cloud Deploy pipelines, one per app: dev -> beta -> prod. What gets deployed to each stage
# (Cloud Run services and their settings) lives in deploy/<app>/ and is applied by Cloud
# Deploy, not by OpenTofu, so the two tools never manage the same resource.
#
# Cloud Deploy allows one Cloud Run service per target, so each app has its own pipeline
# and targets. The web app's targets keep their original names (dev, beta, prod).

locals {
  sorted_stages = [for s in sort([for name, s in var.stages : format("%03d:%s", s.order, name)]) : split(":", s)[1]]
  deploy_bucket = "gs://${var.region}.deploy-artifacts.${var.project_id}.appspot.com"

  apps = {
    web = {
      pipeline      = "tgd-web"
      description   = "Teacher Games Dashboard web app"
      target_prefix = ""
    }
    api = {
      pipeline      = "tgd-api"
      description   = "Teacher Games Dashboard API"
      target_prefix = "api-"
    }
  }

  # Cloud Run's predictable URL for each stage's API service. The web app's nginx forwards
  # /api/* there. Must match metadata.name in deploy/api/run/service-<stage>.yaml.
  api_origin = { for stage in keys(var.stages) : stage => "https://tgd-api-${stage}-${local.project_number}.${var.region}.run.app" }
  # The website's address per stage. The API builds its sign-in callback URL from it and checks
  # it against the Origin header of state-changing requests.
  web_origin = { for stage in keys(var.stages) : stage => "https://tgd-web-${stage}-${local.project_number}.${var.region}.run.app" }

  # One target per (app, stage), keyed "app/stage".
  targets = {
    for pair in setproduct(keys(local.apps), keys(var.stages)) : "${pair[0]}/${pair[1]}" => {
      app   = pair[0]
      stage = pair[1]
      name  = "${local.apps[pair[0]].target_prefix}${pair[1]}"
    }
  }
}

resource "google_clouddeploy_target" "stage" {
  for_each = local.targets

  name             = each.value.name
  location         = var.region
  description      = each.value.app == "web" ? var.stages[each.value.stage].description : "API. ${var.stages[each.value.stage].description}"
  require_approval = var.stages[each.value.stage].require_approval

  run {
    location = "projects/${var.project_id}/locations/${var.region}"
  }

  # Values substituted into deploy/<app>/run/*.yaml at render time ("# from-param:").
  deploy_parameters = merge(
    { runtimeServiceAccount = each.value.app == "web" ? google_service_account.web_runtime.email : google_service_account.api_runtime[each.value.stage].email },
    each.value.app == "web" ? { apiOrigin = local.api_origin[each.value.stage] } : { projectId = var.project_id, webOrigin = local.web_origin[each.value.stage] },
  )

  execution_configs {
    usages           = var.stages[each.value.stage].verify ? ["RENDER", "DEPLOY", "VERIFY"] : ["RENDER", "DEPLOY"]
    service_account  = google_service_account.deploy_runner.email
    artifact_storage = local.deploy_bucket
  }
}

resource "google_clouddeploy_delivery_pipeline" "app" {
  for_each = local.apps

  name        = each.value.pipeline
  location    = var.region
  description = each.value.description

  serial_pipeline {
    dynamic "stages" {
      for_each = local.sorted_stages
      content {
        target_id = google_clouddeploy_target.stage["${each.key}/${stages.value}"].name
        profiles  = [stages.value] # matching profile in deploy/<app>/skaffold.yaml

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

# The web app's pipeline and targets existed before the API; keep them (and their release
# history) under their new addresses instead of destroying and recreating them.
moved {
  from = google_clouddeploy_delivery_pipeline.web
  to   = google_clouddeploy_delivery_pipeline.app["web"]
}
moved {
  from = google_clouddeploy_target.stage["dev"]
  to   = google_clouddeploy_target.stage["web/dev"]
}
moved {
  from = google_clouddeploy_target.stage["beta"]
  to   = google_clouddeploy_target.stage["web/beta"]
}
moved {
  from = google_clouddeploy_target.stage["prod"]
  to   = google_clouddeploy_target.stage["web/prod"]
}
