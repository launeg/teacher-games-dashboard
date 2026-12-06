import type { Context } from 'hono'
import { deleteCookie, getCookie, setCookie } from 'hono/cookie'
import { z } from 'zod'
import type { Config } from '../config'
import type { SignInChecks } from './identity'

// Two cookies, both HttpOnly (page scripts can't read them) and SameSite=Lax (not sent on
// cross-site form posts). Over https (every deployed stage) they're also Secure, and the
// session cookie uses the __Host- prefix, which pins it to this exact origin and path "/".
// Locally over plain http, browsers refuse those, so the names differ.

const SIGN_IN_PATH = '/api/auth'
const SIGN_IN_MAX_AGE = 10 * 60 // seconds to finish signing in at Google

const secure = (config: Config) => config.publicOrigin.startsWith('https://')
const sessionName = (config: Config) => (secure(config) ? '__Host-tgd_session' : 'tgd_session')
const signInName = (config: Config) => (secure(config) ? '__Secure-tgd_sign_in' : 'tgd_sign_in')

export function readSessionCookie(c: Context, config: Config): string | undefined {
  return getCookie(c, sessionName(config))
}

export function writeSessionCookie(c: Context, config: Config, token: string, expiresAt: Date) {
  setCookie(c, sessionName(config), token, {
    path: '/',
    httpOnly: true,
    secure: secure(config),
    sameSite: 'Lax',
    expires: expiresAt,
  })
}

export function clearSessionCookie(c: Context, config: Config) {
  deleteCookie(c, sessionName(config), { path: '/', secure: secure(config) })
}

/** What we remember between sending the browser to Google and it coming back. */
const PendingSignIn = z.object({
  state: z.string(),
  nonce: z.string(),
  codeVerifier: z.string(),
  returnTo: z.string(),
})
export type PendingSignIn = SignInChecks & { returnTo: string }

export function writeSignInCookie(c: Context, config: Config, pending: PendingSignIn) {
  setCookie(c, signInName(config), Buffer.from(JSON.stringify(pending)).toString('base64url'), {
    path: SIGN_IN_PATH,
    httpOnly: true,
    secure: secure(config),
    sameSite: 'Lax', // must survive the top-level redirect back from Google
    maxAge: SIGN_IN_MAX_AGE,
  })
}

/** Reads and deletes the pending sign-in (it's single-use). Undefined if missing or garbled. */
export function takeSignInCookie(c: Context, config: Config): PendingSignIn | undefined {
  const raw = getCookie(c, signInName(config))
  if (raw === undefined) return undefined
  deleteCookie(c, signInName(config), { path: SIGN_IN_PATH, secure: secure(config) })
  try {
    return PendingSignIn.parse(JSON.parse(Buffer.from(raw, 'base64url').toString('utf8')))
  } catch {
    return undefined
  }
}

/**
 * Where to go after signing in. Only paths on our own site: "/teacher/games" yes;
 * "//evil.example", "https://evil.example" and "/\\evil.example" (which some browsers treat
 * as another site) no. Anything else becomes "/".
 */
export function safeReturnTo(value: string | undefined): string {
  if (!value || value.length > 512) return '/'
  if (!value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\')) return '/'
  if ([...value].some((ch) => ch.charCodeAt(0) < 0x20 || ch.charCodeAt(0) === 0x7f)) return '/' // control characters
  return value
}
