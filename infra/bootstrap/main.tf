# Bootstrap: the one bucket that stores OpenTofu state for everything else.
# It has to exist before any other stack can use it, so it's created first with local
# state, and then this stack's own state is moved into the bucket (see infra/README.md).

terraform {
  required_version = ">= 1.8"
  required_providers {
    google = {
      source  = "hashicorp/google"
      version = "~> 7.0"
    }
  }
  backend "gcs" {
    bucket = "tgd-nwang-tofu-state"
    prefix = "bootstrap"
  }
}

variable "project_id" {
  type    = string
  default = "tgd-nwang"
}

variable "region" {
  type    = string
  default = "us-central1"
}

provider "google" {
  project = var.project_id
  region  = var.region
}

resource "google_storage_bucket" "tofu_state" {
  name     = "${var.project_id}-tofu-state"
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

output "state_bucket" {
  value = google_storage_bucket.tofu_state.name
}
