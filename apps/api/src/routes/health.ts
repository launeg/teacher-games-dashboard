import { createRoute, z } from '@hono/zod-openapi'
import type { Config } from '../config'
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

export function healthRoutes(config: Config) {
  return createRouter().openapi(route, (c) =>
    c.json({ status: 'ok' as const, version: config.version, stage: config.stage }, 200),
  )
}
