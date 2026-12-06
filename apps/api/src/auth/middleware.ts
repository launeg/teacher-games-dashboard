import type { MiddlewareHandler } from 'hono'
import type { Config } from '../config'
import type { Database } from '../db/client'
import type { AppEnv } from '../env'
import { ApiError } from '../errors'
import { clearSessionCookie, readSessionCookie, writeSessionCookie } from './cookies'
import { validateSession } from './sessions'

/**
 * Lets the request through only with a valid session, and sets c.get('teacher').
 * Otherwise: 401 problem `unauthenticated`.
 *
 * Authorization (who may see what) is the route's job: every query must be limited to the
 * signed-in teacher's own rows, and another teacher's row must look like it doesn't exist
 * (404, not 403). See README, "Signing in and ownership".
 */
export function requireTeacher(config: Config, database: Database): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const token = readSessionCookie(c, config)
    const session = token ? await validateSession(database.db, token) : null
    if (!session) {
      if (token) clearSessionCookie(c, config)
      throw new ApiError(401, 'unauthenticated', 'Sign in first')
    }
    if (session.renewedUntil && token) writeSessionCookie(c, config, token, session.renewedUntil)
    c.set('teacher', session.teacher)
    await next()
  }
}

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])

/**
 * Cross-site request forgery guard, on top of SameSite=Lax cookies: a request that carries
 * a session cookie and changes something must come from our own website (Origin header).
 * Requests without a session cookie can't act as anyone, so they pass.
 */
export function sameOriginWrites(config: Config): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    if (!SAFE_METHODS.has(c.req.method) && readSessionCookie(c, config) !== undefined) {
      if (c.req.header('origin') !== config.publicOrigin) {
        throw new ApiError(403, 'cross_origin_request', 'Request must come from the website')
      }
    }
    await next()
  }
}
