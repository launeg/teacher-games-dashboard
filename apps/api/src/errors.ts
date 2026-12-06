import { z } from '@hono/zod-openapi'
import type { Context } from 'hono'
import type { ContentfulStatusCode } from 'hono/utils/http-status'
import type { ZodError } from 'zod'
import type { AppEnv } from './env'

// Every error response uses one shape: "Problem Details" (RFC 9457), content type
// application/problem+json. Clients branch on `code`, which never changes once published;
// `title` and `detail` are for humans and may be reworded.

export const ProblemSchema = z
  .object({
    type: z.string().openapi({ example: 'about:blank' }),
    title: z.string().openapi({ example: 'Invalid request' }),
    status: z.number().int().openapi({ example: 400 }),
    code: z.string().openapi({
      description: 'Stable, machine-readable error code. Branch on this, never on title or detail.',
      example: 'validation_failed',
    }),
    detail: z.string().optional(),
    requestId: z.string().optional().openapi({ description: 'Quote this when reporting a problem.' }),
    errors: z
      .array(z.object({ path: z.string(), message: z.string() }))
      .optional()
      .openapi({ description: 'Present for validation_failed: one entry per invalid field.' }),
  })
  .openapi('Problem')

export type Problem = z.infer<typeof ProblemSchema>

/**
 * Throw this from a handler for an expected failure (not found, forbidden, conflict...).
 * Anything else that's thrown becomes a 500 with no internal details exposed.
 */
export class ApiError extends Error {
  constructor(
    readonly status: ContentfulStatusCode,
    readonly code: string,
    readonly title: string,
    readonly detail?: string,
  ) {
    super(detail ?? title)
    this.name = 'ApiError'
  }
}

export function problemResponse(c: Context<AppEnv>, problem: Omit<Problem, 'type' | 'requestId'>): Response {
  const body: Problem = { type: 'about:blank', ...problem, requestId: c.get('requestId') }
  return c.body(JSON.stringify(body), problem.status as ContentfulStatusCode, {
    'Content-Type': 'application/problem+json',
  })
}

export function validationProblem(c: Context<AppEnv>, error: ZodError): Response {
  return problemResponse(c, {
    status: 400,
    code: 'validation_failed',
    title: 'Invalid request',
    detail: 'Some fields are missing or invalid.',
    errors: error.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message })),
  })
}
