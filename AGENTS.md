# Engineering Guide for AI-Assisted Work

## Project intent

Teacher Games Dashboard is a full-stack learning-activity authoring and delivery tool for non-technical teachers. It is evidence of real software engineering: clear boundaries, persistence, authorization, tests, and documented tradeoffs matter more than feature count.

## Non-negotiable boundaries

- Do not blindly trust or execute generated or user-supplied HTML, JavaScript, or arbitrary code. Separate adversarial review and testing pipeline required.
- Represent activities as validated structured data and render them with owned React templates.
- Document database, microservices, Kubernetes, a per-game VM on GCP, or a code sandbox can be added at later phases but not P0.
- Do not add branded AI-provider claims or mocked provider behavior. A future content connector must be provider-neutral, server-side, optional, and validated.
- Preserve teacher/student authorization boundaries in every API and UI change.

## Implementation expectations

- Prefer TypeScript for new or touched application code.
- Keep the backend API and database schema explicit. Use migrations for persisted schema changes (see "Database migrations").
- Add tests for scoring, validation, and authorization-sensitive paths. Create e2e tests with npm and playwright.
- Coverage: CI fails if coverage drops below the floor set in each app's Vitest config (`apps/web/vite.config.ts`, `apps/api/vitest.config.ts`: `test.coverage.thresholds`). The floor only goes up: raise it when you add tests, never lower it to make CI pass. Aim for 90%+ on new and changed code. Pure logic in `src/lib/` must be 100% covered.
- Keep pull requests small and explain the user impact, data impact, and tests run. Split features into small PR-able tasks that are self-contained and tested.
- Every PR description lists the issue's acceptance criteria with evidence for each one (test name, command output, screenshot, or CI run link). Use `.github/pull_request_template.md`.
- Update the relevant documentation when a feature or architecture decision changes.

## Module boundaries

The backend is split into modules (for example identity, classes, library, activities, delivery). Each module owns its own database tables.

- Modules talk to each other only through the service functions their `index.ts` exports. Never import another module's tables, schema definitions, queries, or internal files.
- A module never reads or writes another module's tables directly, not even "just one join". Ask the owning module for the data through its service functions.
- Shared types that cross modules or apps (for example the game contract) live in `packages/`.
- This will be enforced by a lint rule once the first backend modules exist. Until then, reviewers enforce it.

## Database migrations

The same image moves dev → beta → prod, and any stage can be rolled back to the previous release. So every migration must work with both the new code and the code currently running. Use expand/contract:

1. **Expand:** add new tables, nullable columns, or new indexes. Nothing old is removed or renamed.
2. **Migrate:** ship code that writes the new shape (and the old one, if still read), then backfill existing rows.
3. **Contract:** in a later release, once nothing reads the old shape, remove it.

- Never rename or drop a column or table in the same release as the code that stops using it.
- Migrations are forward-only and run before the new code serves traffic. Don't edit a migration that has already run in any stage; add a new one.
- The PR's "Data" impact line says which step (expand, migrate, contract) the PR is.

## API changes

The website and the API deploy, promote, and roll back separately, so at any moment a stage may run a newer API with an older website, or the reverse (including after a rollback). There is no required deploy order; both sides must tolerate the other being a version ahead or behind. This follows Google's API compatibility rules ([AIP-180](https://google.aip.dev/180), [AIP-181](https://google.aip.dev/181)) and DORA's "deploy independently" guidance.

- **A newer API never breaks the deployed website.** Add, don't break: new endpoints and new optional fields are fine. Don't remove or rename fields, make an optional input required, or change what an error `code` means.
- **A newer website survives an older API.** Ignore unknown response fields. If a new endpoint isn't there yet (404 `not_found`), hide or disable that feature instead of breaking the page. Ship larger features behind a flag and turn it on once both sides are deployed.
- **Replacing something** uses expand/contract: add the new version, move the website to it, remove the old one in a later PR once no deployed website uses it.
- Errors are Problem Details (`application/problem+json`) with a stable `code`. See `apps/api/README.md`.

## Required change workflow

Before implementing a non-trivial change:

1. Identify the affected product flow, API contract, data model, and authorization boundary.
2. Write the smallest implementation plan and state what is intentionally out of scope.
3. Add or update tests before declaring the work complete.
4. Update `README.md` when setup, user-visible behavior, or supported features change.
5. Update `docs/ARCHITECTURE.md` or `docs/DATA_MODEL.md` when boundaries, persistence, runtime behavior, or data contracts change.

## Definition of done

A feature is not complete until:

- The happy path and relevant failure/authorization path are tested.
- Edge cases and failure modes are defined and tested.
- Input and persisted game definitions are schema-validated and contract hardened.
- No student PII is introduced. Student-facing identifiers must remain pseudonymous.
- The game runtime only uses supported, owned mechanics and assets.
- Documentation reflects the implemented behavior rather than an aspirational design.
- The PR shows evidence that each acceptance criterion is met, and CI (`ci-ok`) passes.

## Working style

- Read `docs/PRODUCT_SPEC.md`, `docs/ARCHITECTURE.md`, and `docs/DATA_MODEL.md` before proposing a significant change.
- Before coding a new feature, state the smallest implementation plan and identify out-of-scope work.
- Do not create artificial commits or pad the project with generic boilerplate.
