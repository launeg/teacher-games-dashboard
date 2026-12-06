variable "project_id" {
  description = "GCP project that hosts every stage (dev, beta, prod) for now."
  type        = string
}

variable "region" {
  type = string
}

variable "github_repo" {
  description = "owner/name. Only workflows in this repo may deploy (Workload Identity Federation)."
  type        = string
}

variable "github_repo_id" {
  description = "GitHub's numeric ID for github_repo (stable across renames). curl https://api.github.com/repos/OWNER/NAME | jq .id"
  type        = string
}

variable "github_owner_id" {
  description = "GitHub's numeric ID for the repo's owner. Same API response: .owner.id"
  type        = string
}

variable "billing_account" {
  description = "Billing account ID. Not committed: set TF_VAR_billing_account (see infra/README.md)."
  type        = string
}

variable "owners" {
  description = "People with full control of the project (roles/owner)."
  type        = list(string)
}

variable "admins" {
  description = "People with the Admin role (roles/admin): almost everything except some owner-only actions."
  type        = list(string)
}

variable "stages" {
  description = "Deployment stages, in promotion order."
  type = map(object({
    order            = number
    description      = string
    require_approval = bool
    verify           = bool
  }))

  validation {
    condition     = length(distinct([for s in values(var.stages) : s.order])) == length(var.stages)
    error_message = "Each stage needs a different order."
  }
  validation {
    condition     = alltrue([for s in values(var.stages) : s.order >= 1 && s.order <= 999 && floor(s.order) == s.order])
    error_message = "Stage order must be a whole number from 1 to 999."
  }
  validation {
    condition     = alltrue([for name in keys(var.stages) : can(regex("^[a-z][a-z0-9-]*$", name))])
    error_message = "Stage names must be lowercase letters, digits and dashes."
  }
}

variable "neon_org_id" {
  description = "Neon organization that owns the database project (not secret; shown in Neon's console)."
  type        = string
}
