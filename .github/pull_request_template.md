## What and why

<!-- One or two sentences: what changes, and the problem it solves. -->

Closes #

## Acceptance criteria and evidence

<!--
Copy the acceptance criteria from the issue. For each one, link or paste proof that it is met:
a test name, command output, a screenshot or short recording, or a link to the CI run.
"It works on my machine" is not evidence.
-->

| Acceptance criterion | Evidence |
|---|---|
|  |  |

## Impact

- **Users (teachers / students):** <!-- what they will notice, or "none" -->
- **Data:** <!-- new or changed tables/fields, migrations (which expand/contract step), or "none" -->
- **Security / authorization:** <!-- who can now see or change what, or "none" -->

## Tests run

- [ ] `npm run lint`
- [ ] `npm run typecheck`
- [ ] `npm run coverage` (unit tests + coverage gate)
- [ ] `npm run e2e` (if a user flow changed)
- [ ] Added or updated tests for the new behavior, including a failure or authorization case

## Out of scope

<!-- What this PR deliberately does not do, with follow-up issues if any. -->

## Checklist

- [ ] Small and self-contained (one feature or fix)
- [ ] Docs updated if setup, behavior, architecture or data model changed
- [ ] No student personal data added (student identifiers stay pseudonymous)
