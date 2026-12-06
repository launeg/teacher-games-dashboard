import { createRoute, z } from '@hono/zod-openapi'
import type { Config } from '../config'
import type { Database } from '../db/client'
import { ApiError } from '../errors'
import { createRouter } from '../router'

const HealthSchema = z
  .object({
    status: z.literal('ok'),
    version: z.string().openapi({ description: 'Git commit the running image was built from.' }),
    stage: z.string().openapi({ example: 'dev' }),
  })
  .openapi('Health')

const route = createRoute({
  method: 'get',
  path: '/health',
  tags: ['platform'],
  summary: 'Is the API up, and which version is running?',
  responses: {
    200: { description: 'The API is up.', content: { 'application/json': { schema: HealthSchema } } },
  },
})

const ReadySchema = z
  .object({ status: z.literal('ok'), database: z.literal('ok') })
  .openapi('Ready')

const readyRoute = createRoute({
  method: 'get',
  path: '/ready',
  tags: ['platform'],
  summary: 'Can the API reach everything it depends on (the database)?',
  description:
    'Unlike /health, this wakes the database, so it is for smoke tests and humans, not frequent probes.',
  responses: {
    200: { description: 'The API and its database are reachable.', content: { 'application/json': { schema: ReadySchema } } },
    503: { description: 'A dependency is unreachable (code `dependency_unavailable`).' },
  },
})

export function healthRoutes(config: Config, database: Database) {
  return createRouter()
    .openapi(route, (c) => c.json({ status: 'ok' as const, version: config.version, stage: config.stage }, 200))
    .openapi(readyRoute, async (c) => {
      try {
        await database.ping()
      } catch (err) {
        c.get('log').error('database unreachable', { err })
        throw new ApiError(503, 'dependency_unavailable', 'The database is unreachable')
      }
      return c.json({ status: 'ok' as const, database: 'ok' as const }, 200)
    })
}
