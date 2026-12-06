# API (`@tgd/api`)

The backend: a Node service built with [Hono](https://hono.dev) and [Zod](https://zod.dev). Every route is under `/api`. In production the website's nginx forwards `/api/*` here, so the browser only ever talks to one origin.

```bash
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
| `src/routes/` | Route groups. `health.ts` is the smallest example |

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
