import { OpenAPIHono } from '@hono/zod-openapi'
import { bodyLimit } from 'hono/body-limit'
import { HTTPException } from 'hono/http-exception'
import { requestId } from 'hono/request-id'
import { secureHeaders } from 'hono/secure-headers'
import type { Config } from './config'
import type { IdentityProvider } from './auth/identity'
import { sameOriginWrites } from './auth/middleware'
import type { Database } from './db/client'
import type { AppEnv } from './env'
import { ApiError, ProblemSchema, problemResponse } from './errors'
import { traceFields, type Logger } from './logger'
import { authRoutes } from './routes/auth'
import { healthRoutes } from './routes/health'

/** Largest request body the API accepts. Uploads (images, audio) will get their own path. */
export const MAX_BODY_BYTES = 1024 * 1024

export interface Deps {
  config: Config
  logger: Logger
  database: Database
  /** Who signs teachers in: Google when deployed, the mock provider locally (compose.yaml). */
  identity: IdentityProvider
}

/**
 * Builds the whole API. No network or process side effects, so tests call it directly
 * with app.request(...). Every route lives under /api, the same path the web app's nginx
 * forwards, so URLs are identical locally, behind nginx, and on the API's own URL.
 */
export function createApp({ config, logger, database, identity }: Deps) {
  const app = new OpenAPIHono<AppEnv>()

  // 1. Every request gets an ID (returned in the X-Request-Id header) ...
  app.use('*', requestId())

  // 2. ... a logger that carries it, and one log line when it finishes.
  app.use('*', async (c, next) => {
    const started = performance.now()
    const log = logger.child({
      requestId: c.get('requestId'),
      ...traceFields(
        { traceparent: c.req.header('traceparent'), cloudTrace: c.req.header('x-cloud-trace-context') },
        config.gcpProject,
      ),
    })
    c.set('log', log)
    await next()
    const httpRequest = {
      requestMethod: c.req.method,
      requestUrl: c.req.path, // path only: query strings may contain personal data
      status: c.res.status,
      latency: `${((performance.now() - started) / 1000).toFixed(3)}s`,
      userAgent: c.req.header('user-agent'),
    }
    if (c.res.status >= 500) log.error('request failed', { httpRequest })
    else log.info('request', { httpRequest })
  })

  // 3. Safe defaults for every response, and a cap on request size.
  app.use('*', secureHeaders())
  app.use(
    '*',
    bodyLimit({
      maxSize: MAX_BODY_BYTES,
      onError: (c) =>
        problemResponse(c, {
          status: 413,
          code: 'payload_too_large',
          title: 'Request body too large',
          detail: `The limit is ${MAX_BODY_BYTES} bytes.`,
        }),
    }),
  )

  // 4. Changes made with a session cookie must come from our own website (CSRF).
  app.use('/api/*', sameOriginWrites(config))

  // Routes. Each module adds one line here.
  app.route('/api', healthRoutes(config, database))
  app.route('/api', authRoutes(config, database, identity))

  // The API's machine-readable description, generated from the route schemas above.
  // Problem is listed even before a route references it, so clients know the error shape.
  app.openAPIRegistry.register('Problem', ProblemSchema)
  app.doc31('/api/openapi.json', {
    openapi: '3.1.0',
    info: { title: 'Teacher Games Dashboard API', version: config.version },
  })

  app.notFound((c) =>
    problemResponse(c, {
      status: 404,
      code: 'not_found',
      title: 'Not found',
      detail: `No route for ${c.req.method} ${c.req.path}.`,
    }),
  )

  app.onError((err, c) => {
    if (err instanceof ApiError) {
      return problemResponse(c, { status: err.status, code: err.code, title: err.title, detail: err.detail })
    }
    if (err instanceof HTTPException) {
      return problemResponse(c, { status: err.status, code: 'http_error', title: err.message || 'Request failed' })
    }
    // A bug. Log everything; tell the caller nothing internal.
    ;(c.get('log') ?? logger).error('unhandled error', { err })
    return problemResponse(c, {
      status: 500,
      code: 'internal_error',
      title: 'Something went wrong',
      detail: 'The error was logged. Quote the request ID if you report it.',
    })
  })

  return app
}
