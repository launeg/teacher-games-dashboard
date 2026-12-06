import { createRoute, z } from '@hono/zod-openapi'
import type { Config } from '../config'
import type { Database } from '../db/client'
import { teachers } from '../db/schema'
import { clearSessionCookie, readSessionCookie, safeReturnTo, takeSignInCookie, writeSessionCookie, writeSignInCookie } from '../auth/cookies'
import type { IdentityProvider } from '../auth/identity'
import { isInvited } from '../auth/invites'
import { requireTeacher } from '../auth/middleware'
import { createSession, deleteExpiredSessions, deleteSession } from '../auth/sessions'
import { createRouter } from '../router'
import { ProblemSchema } from '../errors'

/** Where the provider sends the browser back to. Registered in the Google console per stage. */
export const CALLBACK_PATH = '/api/auth/google/callback'

/** Why sign-in didn't work; the website's /signin page shows a message for each. */
export type SignInError = 'cancelled' | 'expired' | 'failed' | 'not_invited' | 'unverified_email'

const problem = { 'application/problem+json': { schema: ProblemSchema } }

const startRoute = createRoute({
  method: 'get',
  path: '/auth/google/start',
  tags: ['auth'],
  summary: 'Start signing in with Google',
  description: 'Redirects to Google. Afterwards the browser returns to `returnTo` (a path on this site), or `/`.',
  request: { query: z.object({ returnTo: z.string().optional() }) },
  responses: { 302: { description: "Redirect to Google's sign-in page." } },
})

const callbackRoute = createRoute({
  method: 'get',
  path: '/auth/google/callback',
  tags: ['auth'],
  summary: 'Where Google sends the browser back to',
  request: {
    query: z.object({ code: z.string().optional(), state: z.string().optional(), error: z.string().optional() }),
  },
  responses: {
    302: { description: 'Signed in: redirect to `returnTo`. Not signed in: redirect to `/signin?error=<reason>`.' },
  },
})

const logoutRoute = createRoute({
  method: 'post',
  path: '/auth/logout',
  tags: ['auth'],
  summary: 'Sign out (ends this session everywhere it is used)',
  responses: { 204: { description: 'Signed out (also when already signed out).' } },
})

const MeSchema = z
  .object({ id: z.uuid(), email: z.email(), displayName: z.string().nullable() })
  .openapi('Me')

const meRoute = createRoute({
  method: 'get',
  path: '/me',
  tags: ['auth'],
  summary: 'The signed-in teacher',
  responses: {
    200: { description: 'Signed in.', content: { 'application/json': { schema: MeSchema } } },
    401: { description: 'Not signed in (code `unauthenticated`).', content: problem },
  },
})

export function authRoutes(config: Config, database: Database, identity: IdentityProvider) {
  const { db } = database
  const callbackUrl = config.publicOrigin + CALLBACK_PATH
  const fail = (reason: SignInError) => `/signin?error=${reason}`

  const router = createRouter()

  router.openapi(startRoute, async (c) => {
    const { url, checks } = await identity.start(callbackUrl)
    writeSignInCookie(c, config, { ...checks, returnTo: safeReturnTo(c.req.valid('query').returnTo) })
    return c.redirect(url.href, 302)
  })

  router.openapi(callbackRoute, async (c) => {
    const log = c.get('log')
    const pending = takeSignInCookie(c, config)
    const query = c.req.valid('query')
    if (query.error) return c.redirect(fail(query.error === 'access_denied' ? 'cancelled' : 'failed'), 302)
    if (!pending) return c.redirect(fail('expired'), 302)

    let identityResult
    try {
      // The URL Google redirected to, rebuilt on the website's origin: the API sits behind
      // the website's nginx, so its own host isn't the registered redirect URI.
      const url = new URL(callbackUrl)
      url.search = new URL(c.req.url).search
      identityResult = await identity.finish(url, pending)
    } catch (err) {
      log.warn('sign-in failed at the identity provider', { err })
      return c.redirect(fail('failed'), 302)
    }

    // Never log the email itself: IDs only.
    if (!identityResult.emailVerified) return c.redirect(fail('unverified_email'), 302)
    if (!(await isInvited(db, identityResult.email))) {
      log.info('sign-in refused: not invited')
      return c.redirect(fail('not_invited'), 302)
    }

    const [teacher] = await db
      .insert(teachers)
      .values({ googleSubject: identityResult.subject, email: identityResult.email, displayName: identityResult.name })
      .onConflictDoUpdate({
        target: teachers.googleSubject,
        set: { email: identityResult.email, displayName: identityResult.name ?? null },
      })
      .returning({ id: teachers.id })
    if (!teacher) throw new Error('teacher upsert returned no row')

    await deleteExpiredSessions(db, teacher.id)
    const session = await createSession(db, teacher.id)
    writeSessionCookie(c, config, session.token, session.expiresAt)
    log.info('signed in', { teacherId: teacher.id })
    return c.redirect(pending.returnTo, 302)
  })

  router.openapi(logoutRoute, async (c) => {
    const token = readSessionCookie(c, config)
    if (token) await deleteSession(db, token)
    clearSessionCookie(c, config)
    return c.body(null, 204)
  })

  router.use('/me', requireTeacher(config, database))
  // validateSession reads the teacher fresh from the database, so this is current.
  router.openapi(meRoute, (c) => c.json(c.get('teacher'), 200))

  return router
}
