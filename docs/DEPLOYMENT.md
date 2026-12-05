# Deployment

## How code gets to production

```
PR ──► GitHub Actions: lint, typecheck, tests + coverage, build, end-to-end tests on the Docker image ──► ci-ok (required to merge)
merge to main ──► build image once (tag = commit SHA) ──► Artifact Registry
               ──► Cloud Deploy release ──► dev (auto) ──► beta (smoke test) ──► prod (approval)
```

| Stage | Cloud Run service | How it gets there |
|---|---|---|
| dev (alpha) | `tgd-web-dev` | Automatically on every merge to `main` |
| beta | `tgd-web-beta` | Click **Promote** in Cloud Deploy. Smoke test must pass |
| prod | `tgd-web-prod` | Click **Promote**, then **Approve** |

The same image moves through every stage unchanged. Where to look:

- **GitHub → Actions**: CI jobs for each PR and merge.
- **GCP console → Cloud Deploy → `tgd-web`**: the pipeline, what's in each stage, promote/approve/rollback buttons.
- **GCP console → Cloud Run**: the live services and their URLs.

Files: `apps/web/Dockerfile` + `apps/web/nginx.conf` (container), `deploy/` (Cloud Deploy pipeline and Cloud Run services), `.github/workflows/pipeline.yml` (CI + release).

The repo is an npm workspaces monorepo: apps live in `apps/` (today just `apps/web`, package `@tgd/web`), shared code will live in `packages/`. Run every command below from the repo root; root scripts run the matching script in each workspace.

Cost: everything scales to zero and stays within free tiers at prototype traffic. Each service is capped at 2–3 instances. Budget alerts are set below.

## One-time setup

Run these from the repo root. Use a **personal** Google account, not a work account.

A brand-new project can return `PERMISSION_DENIED` for a few minutes even though you are Owner. Wait a minute and re-run the failed command.

### 1. Variables

```bash
export PROJECT_ID=tgd-<something-unique>   # globally unique, lowercase
export REGION=us-central1
export GITHUB_REPO=launeg/teacher-games-dashboard
```

### 2. Project, billing, budget

```bash
# Separate gcloud "configuration" so a work account stays untouched.
# Switch back later with: gcloud config configurations activate default
gcloud config configurations create tgd
gcloud auth login <your-personal-email>
gcloud projects create $PROJECT_ID
gcloud config set project $PROJECT_ID

gcloud billing accounts list                      # copy the ACCOUNT_ID
export BILLING_ACCOUNT=<ACCOUNT_ID>
gcloud billing projects link $PROJECT_ID --billing-account=$BILLING_ACCOUNT

# Email alerts at $1, $5, $10 of actual spend
gcloud services enable billingbudgets.googleapis.com
gcloud billing budgets create --billing-project=$PROJECT_ID --billing-account=$BILLING_ACCOUNT \
  --display-name="tgd" --budget-amount=10USD \
  --filter-projects=projects/$PROJECT_ID \
  --threshold-rule=percent=0.1 --threshold-rule=percent=0.5 --threshold-rule=percent=1.0
```

### 3. APIs, image registry

```bash
gcloud services enable run.googleapis.com artifactregistry.googleapis.com \
  clouddeploy.googleapis.com cloudbuild.googleapis.com \
  iam.googleapis.com iamcredentials.googleapis.com sts.googleapis.com

gcloud artifacts repositories create tgd --repository-format=docker --location=$REGION

# Keep only the 10 newest images so storage stays under the free 0.5 GB
cat > /tmp/cleanup.json <<'EOF'
[
  {"name": "keep-recent", "action": {"type": "Keep"}, "mostRecentVersions": {"keepCount": 10}},
  {"name": "delete-rest", "action": {"type": "Delete"}, "condition": {"tagState": "any"}}
]
EOF
gcloud artifacts repositories set-cleanup-policies tgd --location=$REGION --policy=/tmp/cleanup.json --no-dry-run
```

### 4. Service accounts

Three robot identities. `web-runtime` is what the website itself runs as. `deploy-runner` is what Cloud Deploy runs as. `github-deployer` is what GitHub Actions runs as.

```bash
gcloud iam service-accounts create web-runtime
gcloud iam service-accounts create deploy-runner
gcloud iam service-accounts create github-deployer
export RUNTIME=web-runtime@$PROJECT_ID.iam.gserviceaccount.com
export RUNNER=deploy-runner@$PROJECT_ID.iam.gserviceaccount.com
export DEPLOYER=github-deployer@$PROJECT_ID.iam.gserviceaccount.com

# web-runtime gets NO roles: a static site needs none. (Without it, Cloud Run would use the
# default compute account, which has Editor on the whole project.)

# run.admin (not run.developer): making a service public needs run.services.setIamPolicy
for role in roles/clouddeploy.jobRunner roles/run.admin; do
  gcloud projects add-iam-policy-binding $PROJECT_ID --member=serviceAccount:$RUNNER --role=$role --condition=None
done
# deploy-runner may deploy services that run as web-runtime, and only that account
gcloud iam service-accounts add-iam-policy-binding $RUNTIME \
  --member=serviceAccount:$RUNNER --role=roles/iam.serviceAccountUser
# deploy-runner must be able to read the image it deploys
gcloud artifacts repositories add-iam-policy-binding tgd --location=$REGION \
  --member=serviceAccount:$RUNNER --role=roles/artifactregistry.reader

for role in roles/artifactregistry.writer roles/clouddeploy.releaser roles/storage.admin; do
  gcloud projects add-iam-policy-binding $PROJECT_ID --member=serviceAccount:$DEPLOYER --role=$role --condition=None
done
# GitHub's identity may hand work to deploy-runner
gcloud iam service-accounts add-iam-policy-binding $RUNNER \
  --member=serviceAccount:$DEPLOYER --role=roles/iam.serviceAccountUser
```

### 5. Let GitHub log in to GCP without a stored key (Workload Identity Federation)

```bash
gcloud iam workload-identity-pools create github --location=global
gcloud iam workload-identity-pools providers create-oidc github \
  --location=global --workload-identity-pool=github \
  --issuer-uri=https://token.actions.githubusercontent.com \
  --attribute-mapping=google.subject=assertion.sub,attribute.repository=assertion.repository \
  --attribute-condition="assertion.repository=='$GITHUB_REPO'"

export PROJECT_NUMBER=$(gcloud projects describe $PROJECT_ID --format='value(projectNumber)')
gcloud iam service-accounts add-iam-policy-binding $DEPLOYER \
  --role=roles/iam.workloadIdentityUser \
  --member="principalSet://iam.googleapis.com/projects/$PROJECT_NUMBER/locations/global/workloadIdentityPools/github/attribute.repository/$GITHUB_REPO"
```

Only workflows in this exact repo can use it.

### 6. Create the pipeline

```bash
sed "s/PROJECT_ID/$PROJECT_ID/g; s/REGION/$REGION/g" deploy/clouddeploy.yaml > /tmp/clouddeploy.yaml
gcloud deploy apply --file=/tmp/clouddeploy.yaml --region=$REGION
```

Re-run these two lines whenever `deploy/clouddeploy.yaml` changes.

The default compute service account has Editor on the whole project and nothing should run as it. After the first rollout, remove that role:

```bash
export PROJECT_NUMBER=$(gcloud projects describe $PROJECT_ID --format='value(projectNumber)')
gcloud projects remove-iam-policy-binding $PROJECT_ID \
  --member=serviceAccount:$PROJECT_NUMBER-compute@developer.gserviceaccount.com --role=roles/editor --condition=None
```

### 7. Tell GitHub where to deploy

These are not secrets, so they are repository **variables**. In the browser: repo → Settings → Secrets and variables → Actions → **Variables** tab → New repository variable, once per row below. Or with the `gh` CLI:

```bash
gh auth login
gh variable set GCP_PROJECT_ID   --repo $GITHUB_REPO --body "$PROJECT_ID"
gh variable set GCP_REGION       --repo $GITHUB_REPO --body "$REGION"
gh variable set GCP_DEPLOYER_SA  --repo $GITHUB_REPO --body "$DEPLOYER"
gh variable set GCP_WIF_PROVIDER --repo $GITHUB_REPO \
  --body "projects/$PROJECT_NUMBER/locations/global/workloadIdentityPools/github/providers/github"
```

### 8. Protect `main` (after the first PR has run CI once)

GitHub → Settings → Rules → Rulesets → New branch ruleset, target `main`:

- Require a pull request before merging (1 approval)
- Require status checks to pass: `ci-ok`
- Block force pushes
- Allow squash merge only (Settings → General → Pull Requests)

## Day to day

- **Ship:** merge a PR. It lands in dev within a few minutes.
- **Promote:** Cloud Deploy → `tgd-web` → the release → **Promote** (dev → beta, then beta → prod), then **Approve** for prod.
- **Roll back:** Cloud Deploy → target → **Rollback**, or promote an older release.
- **Find URLs:** `gcloud run services list --region=$REGION`.

## Command cheat sheet

```bash
# --- Local development ---
npm ci                      # install exact dependencies from package-lock.json
npm run dev                 # web app dev server with hot reload (http://localhost:5173)
npm run lint                # same lint CI runs
npm run typecheck           # TypeScript check (tsc -b), same as CI
npm test                    # run all tests once (Vitest)
npm run test:watch          # re-run tests as you edit
npm run coverage            # tests + coverage gate, same as CI; HTML report in apps/web/coverage/index.html
npx playwright install chromium   # once, downloads the test browser
npm run e2e                 # end-to-end tests (desktop + phone) against a local production build
BASE_URL=https://<stage-url> npm run e2e   # same tests against a deployed stage
npm exec -w @tgd/web -- playwright show-report   # open the last run's report (traces, screenshots)
npm run build               # same build CI runs
npm install <pkg> -w @tgd/web     # add a dependency to the web app (not the root)
docker build -f apps/web/Dockerfile -t tgd-web:local . && docker run --rm -p 8080:8080 tgd-web:local
                            # run the production container at http://localhost:8080

# --- gcloud account (personal config, separate from any work account) ---
gcloud config configurations activate tgd       # switch to this project's account
gcloud config configurations activate default   # switch back
gcloud config configurations list               # which one is active
export REGION=us-central1 PIPE=tgd-web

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

# --- Pipeline definition changes (after editing deploy/clouddeploy.yaml) ---
sed "s/PROJECT_ID/$(gcloud config get-value project)/g; s/REGION/$REGION/g" deploy/clouddeploy.yaml > /tmp/clouddeploy.yaml
gcloud deploy apply --file=/tmp/clouddeploy.yaml --region=$REGION

# --- Git flow (no gh CLI needed) ---
git checkout main && git pull
git checkout -b feat/<short-name>
git add <files> && git commit -m "feat: ..."    # Conventional Commit style
git push -u origin feat/<short-name>             # then open the PR link git prints
```

`<REL>` looks like `rel-7827548-1` (commit SHA + attempt). `<ROLLOUT>` looks like `rel-7827548-1-to-prod-0001`.

## Troubleshooting

- **Rollout fails:** Cloud Deploy → the rollout → failed job → **Logs**, or `gcloud logging read 'resource.type="build"' --freshness=15m`. After fixing, click **Retry** on the failed job (no new release needed).

- **Release step fails with permission denied:** check the `github-deployer` roles in step 4 and that the GitHub variables in step 7 match.
- **Site returns 403 Forbidden:** the services should be public through the `invoker-iam-disabled` annotation in `deploy/run/*.yaml`. If it isn't applied, run
  `gcloud run services add-iam-policy-binding tgd-web-<stage> --region=$REGION --member=allUsers --role=roles/run.invoker`.
- **Beta smoke test fails:** Cloud Deploy → the rollout → **Verify** job logs. To dig deeper, run the full browser tests against beta: `BASE_URL=<beta-url> npm run e2e`.
- **End-to-end tests fail in CI:** the failed run has a `playwright-report` artifact. Download it, unzip, and open `index.html` for screenshots and a step-by-step trace.

## Later (not set up yet)

Automatic promotion with bake time, canary rollouts, alarms and automatic rollback, deploy freeze windows, per-PR preview environments, a database, and Playwright tests as beta's verify step (they run in CI today).
