import { createHash, randomBytes } from 'node:crypto'
import { and, eq, gt, lt } from 'drizzle-orm'
import type { DatabaseClient } from '../db/client'
import { sessions, teachers } from '../db/schema'

/** How long a session lasts without use. */
export const SESSION_DAYS = 30
/** Sessions used with fewer days than this left are extended back to SESSION_DAYS. */
export const RENEW_BELOW_DAYS = 15

const DAY_MS = 86_400_000
type Db = DatabaseClient['db']

export interface SignedInTeacher {
  id: string
  email: string
  displayName: string | null
}

/** The cookie holds the token; the database holds only its hash. */
export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

export async function createSession(db: Db, teacherId: string, now = new Date()) {
  const token = randomBytes(32).toString('base64url')
  const expiresAt = new Date(now.getTime() + SESSION_DAYS * DAY_MS)
  await db.insert(sessions).values({ id: hashToken(token), teacherId, expiresAt })
  return { token, expiresAt }
}

/**
 * The teacher a session token belongs to, or null if it's unknown or expired. Extends the
 * session when it's getting old; `renewedUntil` is then set so the caller refreshes the cookie.
 */
export async function validateSession(db: Db, token: string, now = new Date()) {
  const id = hashToken(token)
  const [row] = await db
    .select({ expiresAt: sessions.expiresAt, id: teachers.id, email: teachers.email, displayName: teachers.displayName })
    .from(sessions)
    .innerJoin(teachers, eq(sessions.teacherId, teachers.id))
    .where(eq(sessions.id, id))
  if (!row) return null
  if (row.expiresAt <= now) {
    await db.delete(sessions).where(eq(sessions.id, id))
    return null
  }
  let renewedUntil: Date | undefined
  if (row.expiresAt.getTime() - now.getTime() < RENEW_BELOW_DAYS * DAY_MS) {
    renewedUntil = new Date(now.getTime() + SESSION_DAYS * DAY_MS)
    await db.update(sessions).set({ expiresAt: renewedUntil }).where(eq(sessions.id, id))
  }
  const teacher: SignedInTeacher = { id: row.id, email: row.email, displayName: row.displayName }
  return { teacher, renewedUntil }
}

export async function deleteSession(db: Db, token: string) {
  await db.delete(sessions).where(eq(sessions.id, hashToken(token)))
}

/** Removes expired sessions for one teacher (called at sign-in, so the table can't grow forever). */
export async function deleteExpiredSessions(db: Db, teacherId: string, now = new Date()) {
  await db.delete(sessions).where(and(eq(sessions.teacherId, teacherId), lt(sessions.expiresAt, now)))
}

/** Number of live sessions for a teacher (for tests and future "sign out everywhere"). */
export async function countSessions(db: Db, teacherId: string, now = new Date()) {
  const rows = await db
    .select({ id: sessions.id })
    .from(sessions)
    .where(and(eq(sessions.teacherId, teacherId), gt(sessions.expiresAt, now)))
  return rows.length
}
