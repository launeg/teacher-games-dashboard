// Talking to the API about who is signed in. The session lives in an HttpOnly cookie that
// page scripts can't read; the browser sends it automatically (same origin, /api).

export interface Teacher {
  id: string
  email: string
  displayName: string | null
}

/** The signed-in teacher, or null when signed out. Throws if the API can't be reached. */
export async function fetchMe(): Promise<Teacher | null> {
  const res = await fetch('/api/me', { headers: { accept: 'application/json' } })
  if (res.status === 401) return null
  if (!res.ok) throw new Error(`GET /api/me failed: ${res.status}`)
  return (await res.json()) as Teacher
}

/** Where the "Sign in with Google" link points. The API sends the browser on to Google. */
export function signInHref(returnTo: string): string {
  return `/api/auth/google/start?returnTo=${encodeURIComponent(returnTo)}`
}

/** Ends the session on the server (so the cookie stops working everywhere). */
export async function signOut(): Promise<void> {
  const res = await fetch('/api/auth/logout', { method: 'POST' })
  if (!res.ok && res.status !== 401) throw new Error(`Sign-out failed: ${res.status}`)
}

/** Messages for /signin?error=<code>, set by the API when sign-in doesn't work. */
export const SIGN_IN_ERRORS: Record<string, string> = {
  not_invited: "This Google account isn't invited yet. Ask us to add your email, then try again.",
  unverified_email: 'Google says this email address isn’t verified yet. Verify it with Google, then try again.',
  cancelled: 'Sign-in was cancelled.',
  expired: 'That took too long, or started in another browser. Please try again.',
  failed: 'Something went wrong signing in. Please try again.',
}
