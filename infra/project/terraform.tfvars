project_id  = "tgd-nwang"
region      = "us-central1"
github_repo = "launeg/teacher-games-dashboard"

# GitHub's numeric IDs for the repo and its owner (stable even if renamed).
github_repo_id  = "1123870865"
github_owner_id = "105654966"

owners = ["user:nathan.wang2323@gmail.com"]
admins = ["user:negringarcialaura@gmail.com"]

stages = {
  dev = {
    order            = 1
    description      = "Alpha. Every merge to main lands here automatically."
    require_approval = false
    verify           = false
  }
  beta = {
    order            = 2
    description      = "Beta. Promoted from dev; runs smoke tests after deploying."
    require_approval = false
    verify           = true
  }
  prod = {
    order            = 3
    description      = "Production. Promotion requires a manual approval."
    require_approval = true
    verify           = false
  }
}

# Neon (Postgres). The API key is not here: NEON_API_KEY, see infra/README.md.
neon_org_id = "org-solitary-credit-84811008"
