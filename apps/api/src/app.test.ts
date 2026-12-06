import { createRoute, z } from '@hono/zod-openapi'
import { HTTPException } from 'hono/http-exception'
import { describe, expect, it } from 'vitest'
import { createApp, MAX_BODY_BYTES } from './app'
import { loadConfig } from './config'
import type { IdentityProvider } from './auth/identity'
import type { Database } from './db/client'
import { ApiError, type Problem } from './errors'
import { createLogger } from './logger'
import { createRouter } from './router'

const healthyDatabase: Database = { ping: async () => {}, db: {} as Database['db'] }
// These tests never sign in (see src/routes/auth.test.ts for that).
const noIdentity: IdentityProvider = {
  start: () => Promise.reject(new Error('not used')),
  finish: () => Promise.reject(new Error('not used')),
}

function setup(env: Record<string, string> = {}, database: Database = healthyDatabase) {
  const lines: Record<string, unknown>[] = []
  const logger = createLogger({ level: 'debug', write: (l) => lines.push(JSON.parse(l)) })
  const app = createApp({ config: loadConfig({ STAGE: 'test', APP_VERSION: 'v1', ...env }), logger, database, identity: noIdentity })
  return { app, lines }
}

// Routes that exist only in tests, to exercise validation and every error path.
function withTestRoutes(app: ReturnType<typeof createApp>) {
  const router = createRouter()
    .openapi(
      createRoute({
        method: 'post',
        path: '/echo',
        request: {
          body: { content: { 'application/json': { schema: z.object({ name: z.string().min(1), age: z.number() }) } } },
        },
        responses: { 200: { description: 'ok', content: { 'application/json': { schema: z.object({ name: z.string() }) } } } },
      }),
      (c) => c.json({ name: c.req.valid('json').name }, 200),
    )
    .get('/expected', () => {
      throw new ApiError(409, 'class_full', 'Class is full', 'This class already has 40 students.')
    })
    .get('/http', () => {
      throw new HTTPException(401, { message: 'Sign in first' })
    })
    .get('/http-no-message', () => {
      throw new HTTPException(403)
    })
    .get('/bug', () => {
      throw new Error('database password is hunter2')
    })
  app.route('/api/test', router)
  return app
}

const json = (body: unknown) => ({
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
})

describe('GET /api/health', () => {
  it('reports status, version and stage', async () => {
    const res = await setup().app.request('/api/health')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ status: 'ok', version: 'v1', stage: 'test' })
  })

  it('returns a request ID and security headers', async () => {
    const res = await setup().app.request('/api/health')
    expect(res.headers.get('x-request-id')).toMatch(/^[\w-]{8,}$/)
    expect(res.headers.get('x-content-type-options')).toBe('nosniff')
    expect(res.headers.get('x-frame-options')).toBe('SAMEORIGIN')
  })
})

describe('GET /api/openapi.json', () => {
  it('describes the routes and the error format', async () => {
    const doc = (await (await setup().app.request('/api/openapi.json')).json()) as {
      openapi: string
      info: { version: string }
      paths: Record<string, unknown>
      components: { schemas: Record<string, unknown> }
    }
    expect(doc.openapi).toBe('3.1.0')
    expect(doc.info.version).toBe('v1')
    expect(doc.paths).toHaveProperty('/api/health')
    expect(doc.components.schemas).toHaveProperty('Problem')
  })
})

describe('errors are always Problem Details', () => {
  it('404 for unknown routes', async () => {
    const res = await setup().app.request('/api/nope')
    expect(res.status).toBe(404)
    expect(res.headers.get('content-type')).toBe('application/problem+json')
    const body = (await res.json()) as Problem
    expect(body).toMatchObject({ type: 'about:blank', status: 404, code: 'not_found' })
    expect(body.requestId).toBe(res.headers.get('x-request-id'))
  })

  it('400 with one entry per invalid field', async () => {
    const app = withTestRoutes(setup().app)
    const res = await app.request('/api/test/echo', json({ name: '' }))
    expect(res.status).toBe(400)
    const body = (await res.json()) as Problem
    expect(body.code).toBe('validation_failed')
    expect(body.errors?.map((e) => e.path).sort()).toEqual(['age', 'name'])
  })

  it('passes valid input through to the handler', async () => {
    const app = withTestRoutes(setup().app)
    const res = await app.request('/api/test/echo', json({ name: 'Ana', age: 15 }))
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ name: 'Ana' })
  })

  it('ApiError keeps its status, code and wording', async () => {
    const res = await withTestRoutes(setup().app).request('/api/test/expected')
    expect(res.status).toBe(409)
    expect(await res.json()).toMatchObject({
      code: 'class_full',
      title: 'Class is full',
      detail: 'This class already has 40 students.',
    })
  })

  it('HTTPException keeps its status', async () => {
    const app = withTestRoutes(setup().app)
    const res = await app.request('/api/test/http')
    expect(res.status).toBe(401)
    expect(await res.json()).toMatchObject({ code: 'http_error', title: 'Sign in first' })
    const bare = await app.request('/api/test/http-no-message')
    expect(bare.status).toBe(403)
    expect(await bare.json()).toMatchObject({ title: 'Request failed' })
  })

  it('500 for bugs: logs the details, exposes none of them', async () => {
    const { app, lines } = setup()
    const res = await withTestRoutes(app).request('/api/test/bug')
    expect(res.status).toBe(500)
    const text = await res.text()
    expect(text).not.toContain('hunter2')
    expect(JSON.parse(text)).toMatchObject({ code: 'internal_error' })
    const logged = lines.find((l) => l.message === 'unhandled error')
    expect(logged).toMatchObject({ severity: 'ERROR', err: { message: 'database password is hunter2' } })
    expect(logged!.requestId).toBe(res.headers.get('x-request-id'))
  })

  it('413 when the body is over the limit', async () => {
    const app = withTestRoutes(setup().app)
    const res = await app.request('/api/test/echo', json({ name: 'x'.repeat(MAX_BODY_BYTES), age: 1 }))
    expect(res.status).toBe(413)
    expect(await res.json()).toMatchObject({ code: 'payload_too_large' })
  })
})

describe('request logging', () => {
  it('logs one line per request with method, path (no query), status and latency', async () => {
    const { app, lines } = setup()
    await app.request('/api/health?email=student@example.com', { headers: { 'user-agent': 'vitest' } })
    const line = lines.find((l) => l.message === 'request')
    expect(line).toMatchObject({
      severity: 'INFO',
      httpRequest: { requestMethod: 'GET', requestUrl: '/api/health', status: 200, userAgent: 'vitest' },
    })
    expect(JSON.stringify(line)).not.toContain('student@example.com')
  })

  it('logs failed requests as errors', async () => {
    const { app, lines } = setup()
    await withTestRoutes(app).request('/api/test/bug')
    expect(lines.find((l) => l.message === 'request failed')).toMatchObject({ severity: 'ERROR' })
  })

  it('links log lines to Cloud Trace when running in GCP', async () => {
    const { app, lines } = setup({ GOOGLE_CLOUD_PROJECT: 'tgd-nwang' })
    const trace = '0af7651916cd43dd8448eb211c80319c'
    await app.request('/api/health', { headers: { traceparent: `00-${trace}-b7ad6b7169203331-01` } })
    expect(lines[0]).toMatchObject({ 'logging.googleapis.com/trace': `projects/tgd-nwang/traces/${trace}` })
  })
})

describe('GET /api/ready', () => {
  it('is ok when the database answers', async () => {
    const res = await setup().app.request('/api/ready')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ status: 'ok', database: 'ok' })
  })

  it('is a 503 problem when the database does not, logging the cause but not returning it', async () => {
    const { app, lines } = setup({}, { ...healthyDatabase, ping: () => Promise.reject(new Error('password authentication failed')) })
    const res = await app.request('/api/ready')
    expect(res.status).toBe(503)
    expect(res.headers.get('content-type')).toContain('application/problem+json')
    const body = (await res.json()) as Problem
    expect(body.code).toBe('dependency_unavailable')
    expect(JSON.stringify(body)).not.toContain('password')
    expect(lines.some((l) => l.message === 'database unreachable')).toBe(true)
  })
})
