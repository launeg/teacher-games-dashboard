terraform {
  required_version = ">= 1.8"
  required_providers {
    google = {
      source  = "hashicorp/google"
      version = "~> 7.0"
    }
    # Neon's official provider is still in beta. Beta releases install only when pinned exactly;
    # upgrade deliberately and read the plan.
    neon = {
      source  = "neondatabase/neon"
      version = "0.19.0-beta.4"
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

# Reads the API key from NEON_API_KEY (see infra/README.md, "Every session").
provider "neon" {}

data "google_project" "this" {}

locals {
  project_number = data.google_project.this.number
}
