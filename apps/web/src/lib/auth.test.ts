import { afterEach, describe, expect, it, vi } from 'vitest'
import { fetchMe, signInHref, signOut } from './auth'

const respond = (status: number, body = '{}') => vi.stubGlobal('fetch', vi.fn(async () => new Response(status === 204 ? null : body, { status })))
afterEach(() => vi.unstubAllGlobals())

describe('fetchMe', () => {
  it('returns the teacher when signed in, null when signed out', async () => {
    respond(200, JSON.stringify({ id: 'x', email: 'a@b.example', displayName: null }))
    expect(await fetchMe()).toEqual({ id: 'x', email: 'a@b.example', displayName: null })
    respond(401)
    expect(await fetchMe()).toBeNull()
  })

  it('throws on other failures, so a server outage is not mistaken for "signed out"', async () => {
    respond(503)
    await expect(fetchMe()).rejects.toThrow(/503/)
  })
})

describe('signOut', () => {
  it('succeeds when the server signs out, or when already signed out', async () => {
    respond(204)
    await expect(signOut()).resolves.toBeUndefined()
    respond(401)
    await expect(signOut()).resolves.toBeUndefined()
  })

  it('throws on other failures (e.g. 403 from a cross-site request)', async () => {
    respond(403)
    await expect(signOut()).rejects.toThrow(/403/)
  })
})

describe('signInHref', () => {
  it('encodes where to return to', () => {
    expect(signInHref('/teacher/games?x=1&y=2')).toBe('/api/auth/google/start?returnTo=%2Fteacher%2Fgames%3Fx%3D1%26y%3D2')
  })
})
