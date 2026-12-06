# 0001. Manage cloud infrastructure with OpenTofu

- **Status:** Accepted
- **Date:** 2026-12-05

## Context

The first deploy pipeline was set up by hand with `gcloud` commands: project APIs, three service accounts and their permissions, the image registry, keyless GitHub login, the Cloud Deploy pipeline, and a budget. Hand-made infrastructure can't be reviewed, drifts silently, and can't be rebuilt reliably (for example, to add a separate production project). The platform is about to grow: an API service, a database, secrets, monitoring, and later a code sandbox in its own project.

## Options considered

| Option | Verdict |
|---|---|
| AWS CDK | AWS only (compiles to CloudFormation). Not usable on GCP |
| CDK for Terraform | Deprecated by HashiCorp on 2025-12-10, repository archived. Community fork exists but carries long-term risk |
| Pulumi (TypeScript) | Strong reuse (components) and same language as the app, but less common, fewer examples, and steers toward its paid service |
| Terraform | Industry standard HCL, best GCP support. Business Source License (no impact for us unless we build a competing product) |
| **OpenTofu** | Same HCL, providers and CLI as Terraform; open source under the Linux Foundation |

## Decision

Use **OpenTofu**, with state in a versioned, private Cloud Storage bucket.

- It's the most common, most reviewable way to define GCP infrastructure. The skills are Terraform skills.
- It's declarative and boring: a reader sees exactly what exists, which matters for a junior owner and for AI-assisted changes.
- It's open source with no license questions if the project becomes a company.
- Reuse comes from modules, which is enough for a few projects and stages.

## Consequences

- Infrastructure changes go through PRs with a `tofu plan` as evidence. `tofu fmt`, `validate` and unit tests (mocked provider) run in CI.
- The existing resources were imported, not recreated. After import, `tofu plan` reported no changes.
- State lives in a separate project, `tgd-nwang-infra`, following Google's "seed project" pattern. Deploy jobs can write any bucket in the app project, so state there could be rewritten by a malicious release.
- Cloud Run services stay managed by Cloud Deploy (from `deploy/`), not OpenTofu, so the two never fight over the same resource.
- Applies run from a laptop with a short-lived token for now. Applying from CI with an approval step, and a read-only plan in CI against real state, are follow-ups.
