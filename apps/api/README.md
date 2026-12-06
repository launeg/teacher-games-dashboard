# API (`@tgd/api`)

The backend: a Node service built with [Hono](https://hono.dev) and [Zod](https://zod.dev). Every route is under `/api`. In production the website's nginx forwards `/api/*` here, so the browser only ever talks to one origin.

```bash
npm run db:up                         # from the repo root: local Postgres and mock Google sign-in in Docker (needed by the API and its tests)
npm run dev:api                       # from the repo root: http://localhost:8081/api/health, reloads on save
npm test -w @tgd/api                  # tests
npm run coverage -w @tgd/api          # tests + coverage gate (same as CI)
curl localhost:8081/api/openapi.json  # the API description, generated from the route schemas
```

## Layout

| File | What it does |
|---|---|
| `src/app.ts` | Builds the app: middleware, routes, error handling. Has no side effects, so tests call it directly |
| `src/server.ts` | Starts the HTTP server and shuts it down cleanly when Cloud Run stops the instance |
| `src/config.ts` | Every setting, read from environment variables and checked at startup |
| `src/router.ts` | `createRouter()`: start every group of routes with this |
| `src/errors.ts` | The error format and `ApiError` |
| `src/logger.ts` | Structured logs for Cloud Logging |
| `src/routes/` | Route groups. `health.ts` is the smallest example; `auth.ts` is sign-in, sign-out and `/me` |
| `src/auth/` | Signing in: the OpenID Connect client (`identity.ts`), sessions, cookies, the invite list, and `requireTeacher()` |
| `src/scripts/invite.ts` | `npm run invite`: manage who may sign in |
| `src/test/` | Test helpers (throwaway databases) |
| `src/db/schema.ts` | The database tables |
| `src/db/client.ts`, `src/db/migrate.ts` | Connecting, and applying migrations at startup |
| `drizzle/` | Generated SQL migrations. Commit them; never edit one that has been merged |

## Adding an endpoint

1. Describe it with `createRoute()`: method, path, request schemas (params, query, body) and response schemas. Validation and the OpenAPI entry come from this.
2. Implement it with `createRouter().openapi(route, handler)`. Inside the handler, `c.req.valid('json')` (or `'query'`, `'param'`) is the already-validated input.
3. Mount the router in `src/app.ts`: `app.route('/api', yourRoutes(...))`.
4. Test it with `app.request(...)` (see `src/app.test.ts`). Cover the happy path, invalid input, and who is *not* allowed to call it.

```ts
const route = createRoute({
  method: 'get',
  path: '/classes/{id}',
  request: { params: z.object({ id: z.string().uuid() }) },
  responses: { 200: { description: 'The class', content: { 'application/json': { schema: ClassSchema } } } },
})

export const classRoutes = () =>
  createRouter().openapi(route, async (c) => {
    const { id } = c.req.valid('param')
    const found = await findClass(id)
    if (!found) throw new ApiError(404, 'class_not_found', 'Class not found')
    return c.json(found, 200)
  })
```

## Errors

Every error response is [Problem Details](https://www.rfc-editor.org/rfc/rfc9457) (`Content-Type: application/problem+json`):

```json
{ "type": "about:blank", "status": 404, "code": "class_not_found", "title": "Class not found", "requestId": "…" }
```

- **`code` is the contract.** Clients branch on it. Once published, a code keeps its meaning. `title` and `detail` are for people and can be reworded.
- **Expected failures:** `throw new ApiError(status, code, title, detail?)`.
- **Invalid input:** handled for you. You get a `400` with `code: "validation_failed"` and one entry per bad field in `errors`.
- **Bugs:** anything else that's thrown becomes a `500` with `code: "internal_error"`. The real error and stack trace go to the logs, never to the caller.

## Logging

Use `c.get('log')` in handlers, not `console.log`. Its lines already carry the request ID (also returned to the client in the `X-Request-Id` header) and link to the request's trace in Cloud Console. Every request also gets one summary line automatically.

Never log personal data: no student names or aliases, emails, or request bodies. Log IDs instead.

## Limits

- **Request bodies:** up to 1 MB (`MAX_BODY_BYTES`); larger requests get `413 payload_too_large`. File uploads will get their own path later.
- **Security headers:** set on every response.
- **CORS:** none, on purpose. The API is only called from the website's own origin.

## Database

Postgres: [Neon](https://neon.com) when deployed (one branch per stage, see `infra/project/neon.tf`), Docker locally (`npm run db:up`; `npm run db:reset` wipes it). Queries use [Drizzle ORM](https://orm.drizzle.team).

**Changing the schema:**

1. Edit `src/db/schema.ts`.
2. `npm run db:generate -w @tgd/api` writes the SQL to `drizzle/`. Read it.
3. Commit both. When the API starts, it applies pending migrations before taking traffic. If one fails, the new version doesn't start, and Cloud Run keeps serving the old one.

**Rules for migrations:**

- **Backward compatible.** While a deploy rolls out, the previous API version runs against the new schema. Add columns and tables freely. To rename or drop, split it across releases: add the new column and write to both, switch reads, then drop the old one in a later release (expand, then contract).
- **Fast.** They run during startup, which Cloud Run allows about 30 seconds. Slow data changes (backfills over big tables) need a separate one-off job.
- **Never edit a merged migration.** Write a new one. Every stage has already recorded the old one as applied.
- **No student personal data.** Students are IDs and teacher-chosen nicknames.

**Connections:** the API uses Neon's pooled URL (`-pooler` in the hostname); migrations use the direct URL, because their lock lasts a whole session. TLS always verifies the server's certificate.

**`/api/health` vs `/api/ready`:** `/health` says the process is up and doesn't touch the database (it's the startup probe, so a sleeping database can't block deploys). `/ready` also checks the database; the beta smoke test calls it.

**Tests:** `src/db/db.test.ts` runs against real Postgres in a throwaway database. Locally, it's skipped with a note if `npm run db:up` isn't running. In CI, a missing database fails the build.

## Signing in and ownership

Teachers sign in with Google ([OpenID Connect](https://openid.net/developers/how-connect-works/), via [`openid-client`](https://github.com/panva/openid-client)). Students don't sign in (that comes with `/api/join`).

**The flow:** `/signin` on the website links to `GET /api/auth/google/start`, which sends the browser to Google with PKCE, `state` and `nonce`, remembered in a short-lived `tgd_sign_in` cookie. Google sends it back to `GET /api/auth/google/callback`. The API verifies the ID token (signature, issuer, audience, expiry, nonce), then checks two things: the email is verified, and it's on the invite list. It then creates or updates the `teachers` row (keyed by Google's stable `sub`, not the email), starts a session and redirects to `returnTo`. On failure it redirects to `/signin?error=<reason>` instead.

**Sessions** live in the `sessions` table. The cookie holds a random token; the table holds only its SHA-256 hash, so a database leak exposes no usable sessions. Sessions last 30 days and are extended when used with under 15 days left. Signing out deletes the row. The cookie is `__Host-tgd_session` over https (`tgd_session` locally): HttpOnly, SameSite=Lax, Secure.

**Protecting a route:** `router.use('/classes/*', requireTeacher(config, database))`, then `c.get('teacher').id` in the handler. Without a valid session: 401 `unauthenticated`.

**Ownership rule (every teacher-data route):** a teacher sees only their own data, unless it's explicitly shared with them later.
- Scope every query by the signed-in teacher: `where(and(eq(classes.id, id), eq(classes.teacherId, teacher.id)))`. Don't load the row first and check ownership afterwards.
- Another teacher's row answers **404**, exactly like a missing row (403 would confirm it exists).
- Never accept a `teacherId` from the request body or URL; it always comes from the session.
- Test it: every new route gets a "teacher B can't read or change teacher A's row" test.

**CSRF:** besides SameSite=Lax, any POST/PUT/PATCH/DELETE that carries a session cookie must have `Origin` equal to `PUBLIC_ORIGIN`, otherwise 403 `cross_origin_request` (`sameOriginWrites` in `src/auth/middleware.ts`).

**Locally and in CI**, a mock provider stands in for Google ([`mock-oauth2-server`](https://github.com/navikt/mock-oauth2-server), in `compose.yaml`; `npm run db:up` starts it). It's real OpenID Connect with signed tokens; its login form accepts any email. Invite yourself first (below), then sign in at http://localhost:5173. The deployed API refuses to start with any issuer other than `https://accounts.google.com`.

### Inviting teachers

Only emails on the invite list can sign in. Emails are case-insensitive.

```bash
npm run invite -w @tgd/api -- add teacher@example.test "me, locally"   # local Docker database
npm run invite -w @tgd/api -- list
npm run invite -w @tgd/api -- remove teacher@example.test

# A deployed stage (dev, beta or prod): use that stage's database URL from Secret Manager.
DATABASE_URL=$(gcloud secrets versions access latest --secret=db-url-prod --project=tgd-nwang) \
  npm run invite -w @tgd/api -- add dad@example.com "Laura's dad"
```

Removing an invite stops future sign-ins; sessions already signed in last until they expire or the teacher signs out.
