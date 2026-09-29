# Engineering Guide for AI-Assisted Work

## Project intent

Teacher Games Dashboard is a full-stack learning-activity authoring and delivery tool for non-technical teachers. It is evidence of real software engineering: clear boundaries, persistence, authorization, tests, and documented tradeoffs matter more than feature count.

## Non-negotiable boundaries

- Do not execute generated or user-supplied HTML, JavaScript, or arbitrary code.
- Represent activities as validated structured data and render them with owned React templates.
- Document database, microservices, Kubernetes, a per-game VM on GCP, or a code sandbox can be added at later phases but not P0.
- Do not add branded AI-provider claims or mocked provider behavior. A future content connector must be provider-neutral, server-side, optional, and validated.
- Preserve teacher/student authorization boundaries in every API and UI change.

## Implementation expectations

- Prefer TypeScript for new or touched application code.
- Keep the backend API and database schema explicit. Use migrations for persisted schema changes.
- Add tests for scoring, validation, and authorization-sensitive paths. Create e2e tests with npm and playwright. Coverage must remain above 90%.
- Keep pull requests small and explain the user impact, data impact, and tests run.
- Update the relevant documentation when a product or architecture decision changes.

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

## Working style

- Read `docs/PRODUCT_SPEC.md`, `docs/ARCHITECTURE.md`, and `docs/DATA_MODEL.md` before proposing a significant change.
- Before coding a new feature, state the smallest implementation plan and identify out-of-scope work.
- Do not create artificial commits or pad the project with generic boilerplate.
