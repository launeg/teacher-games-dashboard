# Teacher Games Dashboard

Teacher Games Dashboard helps teachers turn a lesson idea or existing material into an interactive learning activity. Teachers can plan an activity with lightweight assistance, edit the resulting questions and game rounds, preview the student experience, and eventually run or assign the activity to a class.

The project is intentionally built as a real product workflow rather than a generator of arbitrary executable code. Activities are stored as structured data and rendered by reviewed game templates.

## Start modes

Teachers choose how they want to begin:

1. **Help me plan an activity** — a short guided flow for a learning goal, audience, duration, and desired activity style.
2. **I already have an idea** — a short conversation that turns a teacher's idea into an editable activity draft.
3. **I have materials already** — paste vocabulary, notes, questions, or a passage to seed a draft.

## V1

- Teacher and student roles
- Classes, enrollment, and assignments
- Manually authored multiple-choice activities
- An editable activity builder and student preview
- Student attempts and a teacher results view
- PostgreSQL persistence, REST APIs, and authorization checks

## Tech direction

- React + TypeScript frontend
- Backend API: Node + [Hono](https://hono.dev) + Zod, with an OpenAPI description generated from the routes (`apps/api`)
- PostgreSQL with JSONB activity definitions
- Docker for local development
- Playwright for end-to-end tests

## Status

The existing React prototype establishes the visual direction. The next milestone replaces prototype-only state and mocked generation with a typed, persisted activity model.

See [Product specification](docs/PRODUCT_SPEC.md), [architecture](docs/ARCHITECTURE.md), and [data model](docs/DATA_MODEL.md).
