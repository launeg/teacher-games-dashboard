# Bootstrap: the one bucket that stores OpenTofu state for everything else.
# It lives in its own project, tgd-nwang-infra, not in the app project (tgd-nwang): deploy
# jobs there can read and write every bucket in their own project, and must not be able to
# touch state. Nothing but infrastructure tooling goes in tgd-nwang-infra.
#
# The bucket has to exist before any stack can use it, so a brand-new setup creates it with
# local state first, then moves this stack's own state into it (see infra/README.md).

terraform {
  required_version = ">= 1.8"
  required_providers {
    google = {
      source  = "hashicorp/google"
      version = "~> 7.0"
    }
  }
  backend "gcs" {
    bucket = "tgd-nwang-infra-tofu-state"
    prefix = "bootstrap"
  }
}

variable "infra_project_id" {
  description = "Project that holds infrastructure tooling (state). Created by hand, see docs/DEPLOYMENT.md."
  type        = string
  default     = "tgd-nwang-infra"
}

variable "region" {
  type    = string
  default = "us-central1"
}

variable "owners" {
  description = "Full control of the infra project."
  type        = list(string)
  default     = ["user:nathan.wang2323@gmail.com"]
}

variable "state_editors" {
  description = "People who may read and write state (run plan/apply) without owning the project."
  type        = list(string)
  default     = ["user:negringarcialaura@gmail.com"]

  validation {
    condition     = alltrue([for m in var.state_editors : startswith(m, "user:") || startswith(m, "group:")])
    error_message = "State access is for people (user: or group:), never service accounts."
  }
}

provider "google" {
  project = var.infra_project_id
  region  = var.region
}

resource "google_project_iam_member" "owners" {
  for_each = toset(var.owners)
  project  = var.infra_project_id
  role     = "roles/owner"
  member   = each.value
}

resource "google_storage_bucket" "state" {
  name     = "${var.infra_project_id}-tofu-state"
  location = var.region # us-central1 Standard storage is inside the free tier

  uniform_bucket_level_access = true
  public_access_prevention    = "enforced"

  # Every state change keeps the previous version, so a bad apply can be undone.
  versioning {
    enabled = true
  }

  # Keep the last 20 old versions; delete old versions after 90 days.
  lifecycle_rule {
    condition {
      num_newer_versions = 20
      with_state         = "ARCHIVED"
    }
    action {
      type = "Delete"
    }
  }
  lifecycle_rule {
    condition {
      days_since_noncurrent_time = 90
      with_state                 = "ARCHIVED"
    }
    action {
      type = "Delete"
    }
  }

  lifecycle {
    prevent_destroy = true
  }
}

# Read/write state objects (what plan and apply need), plus seeing the bucket itself.
resource "google_storage_bucket_iam_member" "state_editors" {
  for_each = { for pair in setproduct(var.state_editors, ["roles/storage.objectAdmin", "roles/storage.legacyBucketReader"]) : "${pair[0]}/${pair[1]}" => { member = pair[0], role = pair[1] } }
  bucket   = google_storage_bucket.state.name
  role     = each.value.role
  member   = each.value.member
}

output "state_bucket" {
  value = google_storage_bucket.state.name
}
