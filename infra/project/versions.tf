terraform {
  required_version = ">= 1.8"
  required_providers {
    google = {
      source  = "hashicorp/google"
      version = "~> 7.0"
    }
  }
  # State lives in the bucket created by infra/bootstrap.
  backend "gcs" {
    bucket = "tgd-nwang-infra-tofu-state"
    prefix = "project"
  }
}

provider "google" {
  project = var.project_id
  region  = var.region

  # Billing budget APIs need a "quota project" to bill the API calls to.
  user_project_override = true
  billing_project       = var.project_id
}

data "google_project" "this" {}

locals {
  project_number = data.google_project.this.number
}
