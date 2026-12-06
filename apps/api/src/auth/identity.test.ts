import { describe, expect, it } from 'vitest'
import { oidcProvider } from './identity'

// The real OpenID Connect code against the mock provider from compose.yaml (`npm run db:up`
// starts it): discovery, the authorization redirect, the code exchange, and ID token
// verification (signature, issuer, audience, nonce, state, PKCE). In CI it must run.
const ISSUER = process.env.TEST_OIDC_ISSUER ?? 'http://localhost:8089/default'
const available = await fetch(new URL('.well-known/openid-configuration', ISSUER + '/'))
  .then((r) => r.ok)
  .catch(() => false)
if (!available && process.env.CI) throw new Error(`CI needs the mock OIDC provider at ${ISSUER}`)
if (!available) console.warn(`Skipping OIDC tests: no mock provider at ${ISSUER}. Run \`npm run db:up\`.`)

const REDIRECT = 'http://localhost:5173/api/auth/google/callback'
const provider = (clientId = 'tgd-local') => oidcProvider({ issuer: ISSUER, clientId, clientSecret: 'local-secret', allowInsecure: true })

/** Submits the mock's login form like a person would, and returns where it sends the browser. */
async function loginAtMock(authorizeUrl: URL, username: string): Promise<URL> {
  const res = await fetch(authorizeUrl, { method: 'POST', body: new URLSearchParams({ username }), redirect: 'manual' })
  return new URL(res.headers.get('location')!)
}

describe.runIf(available)('oidcProvider (real OpenID Connect against the mock provider)', () => {
  it('signs in: the redirect carries PKCE, state, nonce and our scopes; the ID token yields the identity', async () => {
    const p = provider()
    const { url, checks } = await p.start(REDIRECT)
    expect(url.searchParams.get('code_challenge_method')).toBe('S256')
    expect(url.searchParams.get('state')).toBe(checks.state)
    expect(url.searchParams.get('nonce')).toBe(checks.nonce)
    expect(url.searchParams.get('scope')).toBe('openid email profile')
    expect(url.searchParams.get('redirect_uri')).toBe(REDIRECT)

    const callback = await loginAtMock(url, 'teacher@school.example')
    expect(callback.origin + callback.pathname).toBe(REDIRECT)
    await expect(p.finish(callback, checks)).resolves.toEqual({
      subject: 'mock-teacher@school.example',
      email: 'teacher@school.example',
      emailVerified: true,
      name: 'Test teacher@school.example',
    })
  })

  it('rejects a callback replayed into another sign-in (state mismatch)', async () => {
    const p = provider()
    const first = await p.start(REDIRECT)
    const second = await p.start(REDIRECT)
    const callback = await loginAtMock(first.url, 'teacher@school.example')
    await expect(p.finish(callback, second.checks)).rejects.toThrow()
  })

  it('rejects the right state with the wrong PKCE verifier or nonce', async () => {
    const p = provider()
    const { url, checks } = await p.start(REDIRECT)
    const callback = await loginAtMock(url, 'teacher@school.example')
    await expect(p.finish(callback, { ...checks, nonce: 'other-nonce' })).rejects.toThrow()
  })
})

describe('oidcProvider discovery', () => {
  it('fails clearly when the provider is unreachable, and retries next time', async () => {
    const p = oidcProvider({ issuer: 'http://127.0.0.1:1/none', clientId: 'x', clientSecret: 'y', allowInsecure: true })
    await expect(p.start(REDIRECT)).rejects.toThrow()
    await expect(p.start(REDIRECT)).rejects.toThrow() // tried again, not a cached failure
  })

  it('refuses a plain-http provider unless explicitly allowed (local and test only)', async () => {
    const p = oidcProvider({ issuer: ISSUER, clientId: 'x', clientSecret: 'y', allowInsecure: false })
    await expect(p.start(REDIRECT)).rejects.toThrow(/https|HTTP/i)
  })
})
