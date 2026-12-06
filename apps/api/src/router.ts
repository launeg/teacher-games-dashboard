import { OpenAPIHono } from '@hono/zod-openapi'
import type { AppEnv } from './env'
import { validationProblem } from './errors'

/**
 * Start every group of routes with this, then mount it with app.route(...) in app.ts.
 * Routes declared with createRoute() + router.openapi() get request validation and
 * appear in /api/openapi.json automatically; invalid input becomes a 400 Problem.
 */
export function createRouter() {
  return new OpenAPIHono<AppEnv>({
    defaultHook: (result, c) => {
      if (!result.success) return validationProblem(c, result.error)
    },
  })
}
