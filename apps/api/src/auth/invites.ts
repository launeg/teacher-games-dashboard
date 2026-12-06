import { asc, eq, sql } from 'drizzle-orm'
import type { DatabaseClient } from '../db/client'
import { teacherInvites } from '../db/schema'

type Db = DatabaseClient['db']

/** Emails compare case-insensitively (Google returns them as typed at sign-up). */
export const normalizeEmail = (email: string) => email.trim().toLowerCase()

export async function isInvited(db: Db, email: string): Promise<boolean> {
  const rows = await db.select({ email: teacherInvites.email }).from(teacherInvites).where(eq(teacherInvites.email, normalizeEmail(email)))
  return rows.length > 0
}

export async function addInvite(db: Db, email: string, note?: string) {
  await db
    .insert(teacherInvites)
    .values({ email: normalizeEmail(email), note })
    // Already invited: keep the existing note unless a new one is given.
    .onConflictDoUpdate({ target: teacherInvites.email, set: { note: sql`coalesce(excluded.note, ${teacherInvites.note})` } })
}

export async function removeInvite(db: Db, email: string): Promise<boolean> {
  const removed = await db.delete(teacherInvites).where(eq(teacherInvites.email, normalizeEmail(email))).returning()
  return removed.length > 0
}

export async function listInvites(db: Db) {
  return db.select().from(teacherInvites).orderBy(asc(teacherInvites.email))
}
