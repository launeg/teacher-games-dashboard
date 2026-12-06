# Infrastructure as code

Everything in GCP is defined here with [OpenTofu](https://opentofu.org) (an open-source fork of Terraform: same language, same Google provider). Why OpenTofu: [ADR 0001](../docs/adr/0001-infrastructure-as-code.md).

| Folder | What it manages | State |
|---|---|---|
| `bootstrap/` | The `tgd-nwang-infra` project's state bucket and who may use it | `gs://tgd-nwang-infra-tofu-state/bootstrap` |
| `project/` | APIs, service accounts and permissions, image registry, release source bucket, keyless GitHub login, Cloud Deploy pipeline and targets, budget, Neon databases, secret slots for the Google sign-in client secrets (`oauth.tf`; the values are added by hand) | `gs://tgd-nwang-infra-tofu-state/project` |

**Two projects.** `tgd-nwang` runs the app (every stage, for now). `tgd-nwang-infra` holds only infrastructure tooling: today the state bucket. Deploy jobs in `tgd-nwang` can read and write every bucket in their own project, so state must not live there. Only people (you and Laura) can read or write state; no robot account can.

**Not managed here:** the Cloud Run services themselves. Cloud Deploy deploys those from `deploy/` on every release. Two tools managing the same resource would fight.

## Setup (once per laptop)

```bash
brew install opentofu
gcloud config configurations activate tgd     # the personal account, never a work account
```

## Every session

OpenTofu authenticates with a short-lived token from the `tgd` gcloud configuration, so it can never act as another account on your machine. The billing account ID isn't committed, so it's read here too.

```bash
export CLOUDSDK_ACTIVE_CONFIG_NAME=tgd
export GOOGLE_OAUTH_ACCESS_TOKEN=$(gcloud auth print-access-token)   # valid ~1 hour
export TF_VAR_billing_account=$(gcloud billing projects describe tgd-nwang --format='value(billingAccountName.basename())')
export NEON_API_KEY=$(gcloud secrets versions access latest --secret=neon-api-key --project=tgd-nwang-infra)   # the database (neon.tf)
```

### Neon notes

- **New database role?** Neon's provider can't read a role's password in the same run that creates it. Apply the role first (`tofu apply -target=neon_role.app`), then apply everything.
- **Rotate a stage's password:** reset the role's password in Neon's console, then bump `secret_data_wo_version` in `neon.tf` and apply. The new connection string goes straight to Secret Manager; passwords never enter OpenTofu state.
- **Google sign-in secrets:** `oauth.tf` creates the empty `google-oauth-client-secret-<stage>` secrets and lets only that stage's API read them. The values (and the OAuth clients themselves) are made by hand: see "Google sign-in" in `docs/DEPLOYMENT.md`.
- **Never "reset from parent" on dev or beta** once prod holds real student data: that copies prod's data into them.

## Making a change

```bash
cd infra/project
tofu init                 # first time, or after provider changes
tofu fmt -recursive ..    # format
tofu test                 # unit tests, no cloud access needed
tofu plan                 # what would change in GCP; read it carefully
tofu apply                # shows the plan again and asks before changing anything
```

Open a PR with the change and paste the relevant part of `tofu plan` into it as evidence. Apply after review.

**Read every plan before applying.** Pay extra attention to anything that will be **destroyed** or **replaced** (`-/+`), and to IAM changes.

## Tests

`project/tests/*.tftest.hcl` run against a mocked Google provider: no credentials, nothing created. CI runs them on every PR (`infra` job), along with `tofu fmt -check` and `tofu validate`. They pin down the rules that matter:

- Promotion order is dev → beta → prod. Only prod needs approval, and only beta runs verification.
- The website's account (`web-runtime`) has no project roles. No robot account gets owner, editor, admin, or any project-wide Cloud Storage role.
- State lives in `tgd-nwang-infra`, is versioned and private, and only people (never service accounts) can access it.
- GitHub can deploy only from `pipeline.yml` running on `main` in this repo (matched by GitHub's numeric repo ID), and can only add objects to the release source bucket.
- The default compute service account never keeps Editor.
- Stages must have distinct orders; a bad `stages` value is rejected before anything is planned.
- The registry keeps 10 images, and budget alerts are at $1, $5 and $10.

Add or update a test whenever you add a rule worth protecting.

## Conventions

- **IAM is additive:** `google_*_iam_member`, one role for one member each. Never use `google_project_iam_policy` or `_binding`: they replace the whole policy and can lock out people and Google's own service agents.
- **Service accounts are least privilege.** Grant `iam.serviceAccountUser` on a specific account, never project-wide.
- **Deploy rights are tied to `.github/workflows/pipeline.yml` on `main`.** Renaming or moving that file, or deploying from a new workflow, needs a matching change to `github_repo_is_deployer` in `project/github_oidc.tf`, or the release step fails to log in.
- **Nothing secret in this folder.** Secret values go in Secret Manager; OpenTofu manages only the secret's existence and who can read it.

## Bootstrap (only for a brand-new project)

The state bucket must exist before any stack can store state in it, so `bootstrap/` starts with local state and then moves its own state into the bucket. First create the infra project by hand (docs/DEPLOYMENT.md, step 1), then:

```bash
cd infra/bootstrap
# 1. Temporarily comment out the backend "gcs" block in main.tf
tofu init && tofu apply
# 2. Restore the backend block, then move the local state into the bucket
tofu init -migrate-state
rm terraform.tfstate terraform.tfstate.backup
```

Then `cd ../project && tofu init && tofu apply`.
