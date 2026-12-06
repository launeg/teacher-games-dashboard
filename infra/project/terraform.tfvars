project_id  = "tgd-nwang"
region      = "us-central1"
github_repo = "launeg/teacher-games-dashboard"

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
