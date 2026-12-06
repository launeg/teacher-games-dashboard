# Deployment

## How code gets to production

```
PR ──► GitHub Actions: lint, typecheck, tests + coverage, build, end-to-end tests on both Docker images ──► ci-ok (required to merge)
merge to main ──► build each image once (tag = commit SHA) ──► Artifact Registry
               ──► one Cloud Deploy release per app ──► dev (auto) ──► beta (smoke test) ──► prod (approval)
```

Two apps, each with its own pipeline (Cloud Deploy allows one Cloud Run service per target):

| Stage | Website (`tgd-web` pipeline) | API (`tgd-api` pipeline) | How it gets there |
|---|---|---|---|
| dev (alpha) | `tgd-web-dev` | `tgd-api-dev` | Automatically on every merge to `main` |
| beta | `tgd-web-beta` | `tgd-api-beta` | Click **Promote** in Cloud Deploy. Smoke test must pass |
| prod | `tgd-web-prod` | `tgd-api-prod` | Click **Promote**, then **Approve** |

The website's nginx forwards `/api/*` to the same stage's API service, so the browser only ever talks to one origin. Each stage's API address is set by OpenTofu (`apiOrigin` in `infra/project/deploy.tf`).

The same image moves through every stage unchanged. Where to look:

- **GitHub → Actions**: CI jobs for each PR and merge.
- **GCP console → Cloud Deploy → `tgd-web` / `tgd-api`**: the pipelines, what's in each stage, promote/approve/rollback buttons.
- **GCP console → Cloud Run**: the live services and their URLs.

Files: `apps/<app>/Dockerfile` (containers; the website's nginx config is `apps/web/nginx.conf.template`), `deploy/<app>/` (Cloud Run services and smoke tests per stage), `infra/project/deploy.tf` (the pipelines), `.github/workflows/pipeline.yml` (CI + release).

The repo is an npm workspaces monorepo: apps live in `apps/` (`apps/web` is the website, package `@tgd/web`; `apps/api` is the API, package `@tgd/api`), shared code will live in `packages/`. Run every command below from the repo root; root scripts run the matching script in each workspace.

Cost: everything scales to zero and stays within free tiers at prototype traffic. Each service is capped at 2–3 instances. Budget alerts are set below.

## One-time setup

Everything in GCP (APIs, service accounts and permissions, image registry, keyless GitHub login, the Cloud Deploy pipeline, the budget) is defined as code in `infra/` with OpenTofu. See [`infra/README.md`](../infra/README.md) for how to plan and apply changes. Only the two projects (the app project and a small `-infra` project for OpenTofu state) and their billing links are created by hand.

Use a **personal** Google account, not a work account. A brand-new project can return `PERMISSION_DENIED` for a few minutes even though you are Owner; wait a minute and re-run.

### 1. Project and billing

```bash
export PROJECT_ID=tgd-<something-unique>   # globally unique, lowercase
export REGION=us-central1

# Separate gcloud "configuration" so a work account stays untouched.
# Switch back later with: gcloud config configurations activate default
gcloud config configurations create tgd
gcloud auth login <your-personal-email>
gcloud projects create $PROJECT_ID
gcloud config set project $PROJECT_ID

gcloud billing accounts list                      # copy the ACCOUNT_ID
gcloud billing projects link $PROJECT_ID --billing-account=<ACCOUNT_ID>

# A second, tiny project that only holds OpenTofu state, out of reach of deploy jobs.
gcloud projects create $PROJECT_ID-infra --name="tgd infra"
gcloud billing projects link $PROJECT_ID-infra --billing-account=<ACCOUNT_ID>
gcloud services enable storage.googleapis.com --project=$PROJECT_ID-infra
```

For a project other than `tgd-nwang`, change the project ID in `infra/project/terraform.tfvars`, `infra_project_id` in `infra/bootstrap/main.tf`, and the state bucket name in both `backend "gcs"` blocks. For a different GitHub repo, also change `github_repo`, `github_repo_id` and `github_owner_id` there (`curl https://api.github.com/repos/OWNER/NAME` shows `id` and `owner.id`).

### 2. Everything else: OpenTofu

Follow [`infra/README.md`](../infra/README.md): bootstrap the state bucket once, then `tofu apply` in `infra/project`. On a brand-new project, an apply can fail right after it enables an API; run it again.

### 3. Google sign-in (OAuth clients)

Teachers sign in with Google. Two OAuth clients, made by hand in the console (Google Auth Platform → Clients; there's no API for this): **tgd-nonprod** (dev, beta and local) and **tgd-prod**. Both are "Web application" clients.

- **Authorized redirect URIs:** `https://tgd-web-<stage>-<project-number>.us-central1.run.app/api/auth/google/callback`, one per stage the client serves. `gcloud run services list` shows the URLs.
- **Client IDs** are public; they're in `deploy/api/run/service-<stage>.yaml`.
- **Client secrets** go in Secret Manager as `google-oauth-client-secret-<stage>` (the secrets and their access are created by `infra/project/oauth.tf`). With the secret copied from the console:
  `printf %s "$(pbpaste)" | gcloud secrets versions add google-oauth-client-secret-dev --data-file=-` (and beta, prod). Then redeploy, or wait for the next release.
- **Who can sign in:** the invite list, per stage. See "Inviting teachers" in [`apps/api/README.md`](../apps/api/README.md).
- While the consent screen is in "Testing", only its listed test users can sign in at all. Publish it (in-house scopes only: openid, email, profile; no Google review needed) before real teachers use it.

### 4. Tell GitHub where to deploy

`tofu output github_variables` (in `infra/project`) prints the four values. They are not secrets, so they are repository **variables**: repo → Settings → Secrets and variables → Actions → **Variables** tab → New repository variable, once each for `GCP_PROJECT_ID`, `GCP_REGION`, `GCP_DEPLOYER_SA`, `GCP_WIF_PROVIDER`.

### 5. Protect `main` (after the first PR has run CI once)

GitHub → Settings → Rules → Rulesets → New branch ruleset, target `main`:

- Require a pull request before merging
- Require status checks to pass: `ci-ok`
- Block force pushes
- Allow squash merge only (Settings → General → Pull Requests)

## Day to day

- **Ship:** merge a PR. It lands in dev within a few minutes.
- **Promote:** Cloud Deploy → the pipeline → the release → **Promote** (dev → beta, then beta → prod), then **Approve** for prod. Promote `tgd-api` and `tgd-web` in any order, or only one of them: each must work with the other a version ahead or behind, including after a rollback ("API changes" in AGENTS.md).
- **If an API rollout fails** (Cloud Deploy shows it as Failed), the previous version is still serving. The usual cause is a failed database migration: look for `migrations failed` in the stage's API logs. GitHub Actions stays green, because the rollout happens after the release job finishes.
- **Roll back:** Cloud Deploy → target → **Rollback**, or promote an older release.
- **Find URLs:** `gcloud run services list --region=$REGION`.

## Command cheat sheet

```bash
# --- Local development ---
npm ci                      # install exact dependencies from package-lock.json
npm run dev                 # web app dev server with hot reload (http://localhost:5173); forwards /api to :8081
npm run dev:api             # API dev server with reload (http://localhost:8081/api/health), in a second terminal
npm run lint                # same lint CI runs
npm run typecheck           # TypeScript check (tsc -b), same as CI
npm test                    # run all tests once (Vitest)
npm run test:watch          # re-run tests as you edit
npm run coverage            # tests + coverage gate, same as CI; HTML report in apps/web/coverage/index.html
npx playwright install chromium   # once, downloads the test browser
npm run e2e                 # end-to-end tests (desktop + phone); tests that sign in need BASE_URL=http://localhost:18080 (npm run stack)
BASE_URL=https://<stage-url> npm run e2e   # against a deployed stage (sign-in tests skipped: real Google)
npm exec -w @tgd/web -- playwright show-report   # open the last run's report (traces, screenshots)
npm run build               # same build CI runs
npm install <pkg> -w @tgd/web     # add a dependency to the web app (not the root)
npm run db:up               # local Postgres + mock Google sign-in (any email; must be invited)
npm run invite -w @tgd/api -- add teacher@example.test   # let that email sign in locally
npm run stack               # all production containers together, as in CI: http://localhost:18080

# --- gcloud account (personal config, separate from any work account) ---
gcloud config configurations activate tgd       # switch to this project's account
gcloud config configurations activate default   # switch back
gcloud config configurations list               # which one is active
export REGION=us-central1 PIPE=tgd-web   # or PIPE=tgd-api (its targets are api-dev, api-beta, api-prod)

# --- Live services ---
gcloud run services list --region=$REGION                      # all stages + URLs
gcloud run services describe tgd-web-beta --region=$REGION     # one service's details
gcloud run revisions list --service=tgd-web-prod --region=$REGION

# --- Releases and promotion (same as the Cloud Deploy console buttons) ---
gcloud deploy releases list --delivery-pipeline=$PIPE --region=$REGION
gcloud deploy releases promote --release=<REL> --delivery-pipeline=$PIPE --region=$REGION --to-target=beta
gcloud deploy releases promote --release=<REL> --delivery-pipeline=$PIPE --region=$REGION --to-target=prod
gcloud deploy rollouts list --release=<REL> --delivery-pipeline=$PIPE --region=$REGION
gcloud deploy rollouts approve <ROLLOUT> --release=<REL> --delivery-pipeline=$PIPE --region=$REGION
gcloud deploy targets rollback prod --delivery-pipeline=$PIPE --region=$REGION

# --- When something fails ---
gcloud deploy rollouts describe <ROLLOUT> --release=<REL> --delivery-pipeline=$PIPE --region=$REGION
gcloud logging read 'resource.type="build"' --freshness=15m --format='value(textPayload)' | grep -i error
gcloud deploy rollouts retry-job <ROLLOUT> --release=<REL> --delivery-pipeline=$PIPE --region=$REGION \
  --phase-id=stable --job-id=deploy          # or --job-id=verify for a failed smoke test
gcloud logging read 'resource.type="cloud_run_revision" AND resource.labels.service_name="tgd-web-prod"' --limit=50

# --- Infrastructure changes (pipeline, permissions, registry, budget) ---
# Edit infra/project/*.tf, then see infra/README.md: tofu plan, review, tofu apply.

# --- Git flow (no gh CLI needed) ---
git checkout main && git pull
git checkout -b feat/<short-name>
git add <files> && git commit -m "feat: ..."    # Conventional Commit style
git push -u origin feat/<short-name>             # then open the PR link git prints
```

`<REL>` looks like `rel-7827548-1` (commit SHA + attempt). `<ROLLOUT>` looks like `rel-7827548-1-to-prod-0001`.

## Troubleshooting

- **Rollout fails:** Cloud Deploy → the rollout → failed job → **Logs**, or `gcloud logging read 'resource.type="build"' --freshness=15m`. After fixing, click **Retry** on the failed job (no new release needed).

- **Release step fails with permission denied:** check the `github-deployer` roles (`infra/project/iam.tf`) and that the GitHub variables in step 4 match.
- **Site returns 403 Forbidden:** the services should be public through the `invoker-iam-disabled` annotation in `deploy/<app>/run/*.yaml`. If it isn't applied, run
  `gcloud run services add-iam-policy-binding tgd-web-<stage> --region=$REGION --member=allUsers --role=roles/run.invoker`.
- **Beta smoke test fails:** Cloud Deploy → the rollout → **Verify** job logs. To dig deeper, run the full browser tests against beta: `BASE_URL=<beta-url> npm run e2e`.
- **Sign-in fails with `redirect_uri_mismatch` at Google:** the stage's callback URL isn't in the OAuth client's redirect URIs (step 3).
- **Sign-in sends you back to `/signin?error=not_invited`:** that email isn't on the stage's invite list (`npm run invite`). `failed`: check the API logs for "sign-in failed at the identity provider" (often a wrong client secret).
- **End-to-end tests fail in CI:** the failed run has a `playwright-report` artifact. Download it, unzip, and open `index.html` for screenshots and a step-by-step trace.

## Later (not set up yet)

Automatic promotion with bake time, canary rollouts, alarms and automatic rollback, deploy freeze windows, per-PR preview environments, and Playwright tests as beta's verify step (they run in CI today). Sign-in beyond the invite list (self sign-up, school SSO).
