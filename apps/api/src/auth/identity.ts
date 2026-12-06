import * as client from 'openid-client'
import { z } from 'zod'
import type { Config } from '../config'

/** Who signed in, as the identity provider (Google) vouches for them. */
export interface Identity {
  /** The provider's stable account ID (`sub`). Emails can change; this can't. */
  subject: string
  email: string
  emailVerified: boolean
  name: string | undefined
}

/** One-time values that tie Google's answer to the browser that started signing in. */
export interface SignInChecks {
  state: string
  nonce: string
  codeVerifier: string
}

/**
 * Signs people in through an OpenID Connect provider. The routes depend only on this, so
 * tests use a fake and never call Google.
 */
export interface IdentityProvider {
  /** Where to send the browser, plus the checks to remember until it comes back. */
  start(redirectUri: string): Promise<{ url: URL; checks: SignInChecks }>
  /**
   * Finishes sign-in from the callback URL. Exchanges the code, then verifies the ID token:
   * signature, issuer, audience, expiry, nonce, state and PKCE. Throws if anything is off.
   */
  finish(callbackUrl: URL, checks: SignInChecks): Promise<Identity>
}

const Claims = z.object({
  sub: z.string().min(1),
  email: z.string().email(),
  email_verified: z.boolean(),
  name: z.string().optional(),
})

/** The real provider: Google when deployed, the mock provider locally and in CI. */
export function oidcProvider(oidc: Config['oidc']): IdentityProvider {
  // Discovery (fetching the provider's endpoints and keys) happens on first use, not at
  // startup, so a provider outage can't stop the API from starting. A failure is retried.
  let configuration: Promise<client.Configuration> | undefined
  const getConfiguration = () => {
    configuration ??= client
      .discovery(
        new URL(oidc.issuer),
        oidc.clientId,
        oidc.clientSecret,
        undefined,
        oidc.allowInsecure ? { execute: [client.allowInsecureRequests] } : undefined,
      )
      .catch((err: unknown) => {
        configuration = undefined
        throw err
      })
    return configuration
  }

  return {
    async start(redirectUri) {
      const config = await getConfiguration()
      const checks: SignInChecks = {
        state: client.randomState(),
        nonce: client.randomNonce(),
        codeVerifier: client.randomPKCECodeVerifier(),
      }
      const url = client.buildAuthorizationUrl(config, {
        redirect_uri: redirectUri,
        scope: 'openid email profile',
        state: checks.state,
        nonce: checks.nonce,
        code_challenge: await client.calculatePKCECodeChallenge(checks.codeVerifier),
        code_challenge_method: 'S256',
        // Always show Google's account chooser, so a shared school computer doesn't silently
        // sign in as whoever used it last.
        prompt: 'select_account',
      })
      return { url, checks }
    },

    async finish(callbackUrl, checks) {
      const config = await getConfiguration()
      const tokens = await client.authorizationCodeGrant(config, callbackUrl, {
        pkceCodeVerifier: checks.codeVerifier,
        expectedState: checks.state,
        expectedNonce: checks.nonce,
        idTokenExpected: true,
      })
      const claims = Claims.parse(tokens.claims())
      return { subject: claims.sub, email: claims.email, emailVerified: claims.email_verified, name: claims.name }
    },
  }
}
