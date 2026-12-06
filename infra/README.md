# Infrastructure as code

Everything in GCP is defined here with [OpenTofu](https://opentofu.org) (an open-source fork of Terraform: same language, same Google provider). Why OpenTofu: [ADR 0001](../docs/adr/0001-infrastructure-as-code.md).

| Folder | What it manages | State |
|---|---|---|
| `bootstrap/` | The Cloud Storage bucket that holds state for everything else | `gs://tgd-nwang-tofu-state/bootstrap` |
| `project/` | APIs, service accounts and permissions, image registry, keyless GitHub login, Cloud Deploy pipeline and targets, budget | `gs://tgd-nwang-tofu-state/project` |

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
```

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
- The website's account (`web-runtime`) has no project roles. No robot account gets owner, editor, admin, or any project-wide Cloud Storage role (that would include the state bucket).
- GitHub can deploy only from workflows on `main` in this repo, and can only add objects to Cloud Deploy's release staging bucket.
- The registry keeps 10 images, and budget alerts are at $1, $5 and $10.

Add or update a test whenever you add a rule worth protecting.

## Conventions

- **IAM is additive:** `google_*_iam_member`, one role for one member each. Never use `google_project_iam_policy` or `_binding`: they replace the whole policy and can lock out people and Google's own service agents.
- **Service accounts are least privilege.** Grant `iam.serviceAccountUser` on a specific account, never project-wide.
- **Nothing secret in this folder.** Secret values go in Secret Manager; OpenTofu manages only the secret's existence and who can read it.

## Bootstrap (only for a brand-new project)

The state bucket must exist before any stack can store state in it, so `bootstrap/` starts with local state and then moves its own state into the bucket:

```bash
cd infra/bootstrap
# 1. Temporarily comment out the backend "gcs" block in main.tf
tofu init && tofu apply
# 2. Restore the backend block, then move the local state into the bucket
tofu init -migrate-state
rm terraform.tfstate terraform.tfstate.backup
```

Then `cd ../project && tofu init && tofu apply`.
