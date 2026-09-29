# Architecture

## Guiding decision

Games are **versioned structured game definitions**, not generated executable applications. The frontend renders each activity through fixed, reviewed templates. This keeps authoring safe, makes activities versionable, and keeps the project focused on product engineering rather than sandboxing untrusted code.

```mermaid
flowchart LR
  T[Teacher builder] --> F[React web app]
  S[Student runner] --> F
  F --> A[Backend API]
  A --> P[(PostgreSQL)]
  A --> C[Optional content connector]
```

## Components

### React web application and game runtime

- Teacher builder for lesson goals, materials, questions, and activities
- Preview that uses the same renderer as the student experience
- Student runner that loads an assigned game, runs owned canvas/template mechanics, gives feedback, and submits an attempt
- Teacher results view

### Backend API

- Authentication and role checks. Roles: Student, Teacher for p0. 1:N relation assumed for now. M:N as later phase.
- CRUD APIs for classes, activities, assignments, and attempts
- Validation of activity definitions before storage or publication
- Authorization boundaries: teachers only manage their own classes and content. Students only access assigned activities and their own attempts

### PostgreSQL

PostgreSQL is the persistence layer. Student records use pseudonymous participant. Do not store student names, emails, birthdays, photos, or profiles (pii). Normalized tables hold relationships and reporting data. JSONB holds versioned activity definitions whose question/round shapes vary by template. (jsonb for p0)

### Optional content connector

This is a future adapter, not a product dependency for V1. A connector may turn a teacher's goal or materials into a proposed structured activity definition. The backend validates the returned data against the supported schema before saving it. The connector must never return code to execute in a browser.

## Game runtime

The runner maps `game.mode` to an owned implementation, such as a Phaser scene or a React template. Game definitions configure allowed mechanics, assets,
learning nodes, and scoring rules; they never provide code to execute.

```text
game definition -> schema validation -> owned game runtime -> student interaction -> attempt API
```

## Real-time sessions

Assignments and individual play use normal HTTP APIs. WebSockets are introduced only for live hosted sessions: joining with a code, host-controlled progression,
and real-time leaderboard updates.

## Preview thumbnails

The publish flow may render a deterministic preview route and capture a screenshot with Playwright. This is a thumbnail/testing capability, not a runtime or sandbox.

## Testing

- Unit tests: activity-definition validation, scoring, and authorization rules
- API tests: teacher/student access boundaries and attempt creation
- Playwright E2E: create an activity, assign it, complete it as a student, verify the teacher results view

Playwright is a testing tool. It is not used to host activities or simulate educational outcomes.

## Deployment direction

One hosted frontend and one backend service are sufficient. Activities run in the student's browser; the backend serves data and records progress. No VM, per-game process, or code sandbox is required.
