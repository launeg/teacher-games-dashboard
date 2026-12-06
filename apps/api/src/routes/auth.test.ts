import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createApp } from '../app'
import { safeReturnTo } from '../auth/cookies'
import type { Identity, IdentityProvider, SignInChecks } from '../auth/identity'
import { addInvite, isInvited, listInvites, removeInvite } from '../auth/invites'
import { countSessions, hashToken, SESSION_DAYS } from '../auth/sessions'
import { loadConfig } from '../config'
import { createDatabase, type DatabaseClient } from '../db/client'
import { sessions, teacherInvites, teachers } from '../db/schema'
import type { Problem } from '../errors'
import { createTestDatabase, databaseAvailable, quietLogger } from '../test/database'
import { CALLBACK_PATH } from './auth'

const available = await databaseAvailable()
const ORIGIN = 'http://localhost:5173'
const DAY = 86_400_000

/** Stands in for Google: hands out a state, then checks the callback carries it back. */
interface FakeGoogle {
  identity: Identity
  failFinish: boolean
  callbacks: URL[]
  provider: IdentityProvider
}

function fakeGoogle(): FakeGoogle {
  const fake: FakeGoogle = {
    identity: { subject: 'google-1', email: 'teacher@school.example', emailVerified: true, name: 'Ms. Teacher' } as Identity,
    failFinish: false,
    callbacks: [] as URL[],
    provider: {
      async start() {
        const checks: SignInChecks = { state: `state-${Math.random()}`, nonce: 'nonce', codeVerifier: 'verifier' }
        return { url: new URL(`https://idp.example/authorize?state=${checks.state}`), checks }
      },
      async finish(url: URL, checks: SignInChecks) {
        fake.callbacks.push(url)
        if (fake.failFinish || url.searchParams.get('state') !== checks.state) throw new Error('state mismatch')
        return fake.identity
      },
    },
  }
  return fake
}

const cookiesFrom = (res: Response) => res.headers.getSetCookie()
const cookieValue = (res: Response, name: string) =>
  cookiesFrom(res)
    .find((c) => c.startsWith(`${name}=`))
    ?.split(';')[0]
    ?.slice(name.length + 1)

describe.runIf(available)('signing in', () => {
  let drop = async () => {}
  let database: DatabaseClient
  let google: FakeGoogle
  let app: ReturnType<typeof createApp>

  beforeAll(async () => {
    const created = await createTestDatabase()
    drop = created.drop
    database = createDatabase(created.url)
  })
  afterAll(async () => {
    await database.close()
    await drop()
  })
  beforeEach(async () => {
    await database.db.delete(teachers)
    await database.db.delete(teacherInvites)
    google = fakeGoogle()
    app = makeApp({})
  })

  function makeApp(env: Record<string, string>) {
    const config = loadConfig({ STAGE: 'test', PUBLIC_ORIGIN: ORIGIN, ...env })
    return createApp({ config, logger: quietLogger, database, identity: google.provider })
  }

  /** Runs the whole flow; returns the final redirect and the session cookie, if any. */
  async function signIn({ returnTo = '/teacher/games', tamperState = false, a = app, cookieName = 'tgd_session' } = {}) {
    const start = await a.request(`/api/auth/google/start?returnTo=${encodeURIComponent(returnTo)}`)
    expect(start.status).toBe(302)
    const state = new URL(start.headers.get('location')!).searchParams.get('state')!
    const signInCookie = cookiesFrom(start).find((c) => c.includes('tgd_sign_in='))!.split(';')[0]!
    const callback = await a.request(`${CALLBACK_PATH}?code=abc&state=${tamperState ? 'forged' : state}`, {
      headers: { cookie: signInCookie },
    })
    expect(callback.status).toBe(302)
    return { location: callback.headers.get('location'), session: cookieValue(callback, cookieName), callback, start }
  }

  const me = (token?: string, a = app, cookieName = 'tgd_session') =>
    a.request('/api/me', token ? { headers: { cookie: `${cookieName}=${token}` } } : {})

  it('signs in an invited teacher, creates their account, and returns to where they were going', async () => {
    await addInvite(database.db, 'teacher@school.example')
    const { location, session, callback } = await signIn()
    expect(location).toBe('/teacher/games')
    expect(session).toBeTruthy()
    const cookie = cookiesFrom(callback).find((c) => c.startsWith('tgd_session='))!
    expect(cookie).toMatch(/HttpOnly/)
    expect(cookie).toMatch(/SameSite=Lax/)
    expect(cookie).toMatch(/Path=\//)

    const res = await me(session)
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ email: 'teacher@school.example', displayName: 'Ms. Teacher' })

    // The callback URL handed to the provider is the website's, not the API's own host.
    expect(google.callbacks[0]?.origin + google.callbacks[0]!.pathname).toBe(ORIGIN + CALLBACK_PATH)
    // Only a hash of the token is stored.
    const [row] = await database.db.select().from(sessions)
    expect(row?.id).toBe(hashToken(session!))
    expect(row?.id).not.toBe(session)
  })

  it('signing in again updates the account instead of creating a second one', async () => {
    await addInvite(database.db, 'teacher@school.example')
    await addInvite(database.db, 'new@school.example')
    await signIn()
    google.identity = { ...google.identity, email: 'new@school.example', name: 'Dr. Teacher' }
    const { session } = await signIn()
    const rows = await database.db.select().from(teachers)
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ email: 'new@school.example', displayName: 'Dr. Teacher' })
    expect(await (await me(session)).json()).toMatchObject({ email: 'new@school.example' })
  })

  it('matches invites case-insensitively', async () => {
    await addInvite(database.db, ' Teacher@School.Example ')
    google.identity = { ...google.identity, email: 'TEACHER@school.example' }
    expect((await signIn()).location).toBe('/teacher/games')
  })

  it.each([
    ['an uninvited email', async () => {}, 'not_invited'],
    ['an unverified email', async (g: FakeGoogle) => void (g.identity = { ...g.identity, emailVerified: false }), 'unverified_email'],
    ['a provider error (bad code, bad token)', async (g: FakeGoogle) => void (g.failFinish = true), 'failed'],
  ])('refuses %s: no account, no session', async (_, arrange, reason) => {
    if (reason !== 'not_invited') await addInvite(database.db, 'teacher@school.example')
    await arrange(google)
    const { location, session } = await signIn()
    expect(location).toBe(`/signin?error=${reason}`)
    expect(session).toBeUndefined()
    expect(await database.db.select().from(teachers)).toEqual([])
  })

  it('refuses a callback whose state does not match the one this browser started with', async () => {
    await addInvite(database.db, 'teacher@school.example')
    const { location, session } = await signIn({ tamperState: true })
    expect(location).toBe('/signin?error=failed')
    expect(session).toBeUndefined()
  })

  it('refuses a callback without the sign-in cookie (expired, or started in another browser)', async () => {
    const res = await app.request(`${CALLBACK_PATH}?code=abc&state=x`)
    expect(res.headers.get('location')).toBe('/signin?error=expired')
  })

  it('treats a tampered sign-in cookie as expired', async () => {
    const res = await app.request(`${CALLBACK_PATH}?code=abc&state=x`, { headers: { cookie: 'tgd_sign_in=not-base64-json' } })
    expect(res.headers.get('location')).toBe('/signin?error=expired')
  })

  it('reports a cancelled Google sign-in as cancelled', async () => {
    const res = await app.request(`${CALLBACK_PATH}?error=access_denied`)
    expect(res.headers.get('location')).toBe('/signin?error=cancelled')
    const other = await app.request(`${CALLBACK_PATH}?error=server_error`)
    expect(other.headers.get('location')).toBe('/signin?error=failed')
  })

  it('never redirects off-site after sign-in', async () => {
    await addInvite(database.db, 'teacher@school.example')
    expect((await signIn({ returnTo: '//evil.example/x' })).location).toBe('/')
  })

  it('GET /api/me is 401 problem+json when signed out, or with an unknown token (and clears it)', async () => {
    const res = await me()
    expect(res.status).toBe(401)
    expect(res.headers.get('content-type')).toContain('application/problem+json')
    expect(((await res.json()) as Problem).code).toBe('unauthenticated')
    const bogus = await me('not-a-real-token')
    expect(bogus.status).toBe(401)
    expect(cookiesFrom(bogus).some((c) => c.startsWith('tgd_session=;'))).toBe(true)
  })

  it('expired sessions stop working and are deleted', async () => {
    await addInvite(database.db, 'teacher@school.example')
    const { session } = await signIn()
    await database.db.update(sessions).set({ expiresAt: new Date(Date.now() - 1000) })
    expect((await me(session)).status).toBe(401)
    expect(await database.db.select().from(sessions)).toEqual([])
  })

  it('sessions in use are extended back to 30 days when under 15 days are left', async () => {
    await addInvite(database.db, 'teacher@school.example')
    const { session } = await signIn()
    const fresh = await me(session)
    expect(cookiesFrom(fresh)).toEqual([]) // plenty of time left: no new cookie

    await database.db.update(sessions).set({ expiresAt: new Date(Date.now() + 10 * DAY) })
    const renewed = await me(session)
    expect(renewed.status).toBe(200)
    expect(cookiesFrom(renewed).some((c) => c.startsWith('tgd_session='))).toBe(true)
    const [row] = await database.db.select().from(sessions)
    expect(row!.expiresAt.getTime()).toBeGreaterThan(Date.now() + (SESSION_DAYS - 1) * DAY)
  })

  it('signing out deletes the session, so the token stops working everywhere', async () => {
    await addInvite(database.db, 'teacher@school.example')
    const { session } = await signIn()
    const res = await app.request('/api/auth/logout', { method: 'POST', headers: { cookie: `tgd_session=${session}`, origin: ORIGIN } })
    expect(res.status).toBe(204)
    expect(cookiesFrom(res).some((c) => c.startsWith('tgd_session=;'))).toBe(true)
    expect((await me(session)).status).toBe(401)
    // Already signed out: still fine.
    expect((await app.request('/api/auth/logout', { method: 'POST' })).status).toBe(204)
  })

  it('rejects changes made with a session cookie from another site (CSRF)', async () => {
    await addInvite(database.db, 'teacher@school.example')
    const { session } = await signIn()
    for (const origin of ['https://evil.example', undefined]) {
      const headers: Record<string, string> = { cookie: `tgd_session=${session}` }
      if (origin) headers.origin = origin
      const res = await app.request('/api/auth/logout', { method: 'POST', headers })
      expect(res.status).toBe(403)
      expect(((await res.json()) as Problem).code).toBe('cross_origin_request')
    }
    expect((await me(session)).status).toBe(200) // still signed in
  })

  it('deleting a teacher deletes their sessions', async () => {
    await addInvite(database.db, 'teacher@school.example')
    const { session } = await signIn()
    const [t] = await database.db.select().from(teachers)
    expect(await countSessions(database.db, t!.id)).toBe(1)
    await database.db.delete(teachers).where(eq(teachers.id, t!.id))
    expect((await me(session)).status).toBe(401)
  })

  it('over https, uses Secure cookies locked to this origin (__Host- prefix)', async () => {
    const https = makeApp({ PUBLIC_ORIGIN: 'https://tgd-web-dev.example' })
    await addInvite(database.db, 'teacher@school.example')
    const start = await https.request('/api/auth/google/start')
    expect(cookiesFrom(start)[0]).toMatch(/^__Secure-tgd_sign_in=.*Secure/)
    const { session, callback } = await signIn({ a: https, cookieName: '__Host-tgd_session' })
    expect(cookiesFrom(callback).find((c) => c.startsWith('__Host-tgd_session='))).toMatch(/Secure/)
    expect((await me(session, https, '__Host-tgd_session')).status).toBe(200)
  })

  it('manages the invite list', async () => {
    await addInvite(database.db, 'Dad@Example.com', "Laura's dad")
    await addInvite(database.db, 'dad@example.com', 'Spanish teacher') // same email: updates the note
    expect(await listInvites(database.db)).toMatchObject([{ email: 'dad@example.com', note: 'Spanish teacher' }])
    expect(await isInvited(database.db, 'DAD@example.com')).toBe(true)
    expect(await removeInvite(database.db, 'dad@EXAMPLE.com')).toBe(true)
    expect(await removeInvite(database.db, 'dad@example.com')).toBe(false)
    expect(await isInvited(database.db, 'dad@example.com')).toBe(false)
  })
})

describe('safeReturnTo', () => {
  it.each([
    ['/teacher/games', '/teacher/games'],
    ['/class/x?tab=1#top', '/class/x?tab=1#top'],
    [undefined, '/'],
    ['', '/'],
    ['//evil.example', '/'],
    ['/\\evil.example', '/'],
    ['https://evil.example', '/'],
    ['javascript:alert(1)', '/'],
    ['/ok\nSet-Cookie: x', '/'],
    ['/' + 'a'.repeat(600), '/'],
  ])('%j -> %j', (input, expected) => expect(safeReturnTo(input)).toBe(expected))
})
