import { randomBytes } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import pg from 'pg'
import { LOCAL_DATABASE_URL } from '../config'
import { createLogger } from '../logger'
import { runMigrations } from '../db/migrate'

// Real-Postgres test helpers. Locally: `npm run db:up` first (tests that need a database are
// skipped, with a note, if Postgres isn't running). In CI a missing database fails the build.

export const ADMIN_URL = process.env.TEST_DATABASE_URL ?? LOCAL_DATABASE_URL
export const MIGRATIONS_DIR = fileURLToPath(new URL('../../drizzle', import.meta.url))
export const quietLogger = createLogger({ level: 'error', write: () => {} })

export async function canConnect(url: string) {
  const c = new pg.Client({ connectionString: url, connectionTimeoutMillis: 2_000 })
  try {
    await c.connect()
    return true
  } catch {
    return false
  } finally {
    await c.end().catch(() => {})
  }
}

export function redact(url: string) {
  const u = new URL(url)
  u.password = u.password ? '***' : ''
  return u.toString()
}

/** True if a test database is reachable. Throws in CI if not, so tests never silently skip there. */
export async function databaseAvailable(): Promise<boolean> {
  const ok = await canConnect(ADMIN_URL)
  if (!ok && process.env.CI) throw new Error(`CI needs Postgres for database tests (${redact(ADMIN_URL)})`)
  if (!ok) console.warn(`Skipping database tests: no Postgres at ${redact(ADMIN_URL)}. Run \`npm run db:up\`.`)
  return ok
}

/** Creates an empty, throwaway database; `drop()` removes it. Optionally applies migrations. */
export async function createTestDatabase({ migrate = true } = {}) {
  const name = `tgd_test_${randomBytes(4).toString('hex')}`
  const url = Object.assign(new URL(ADMIN_URL), { pathname: `/${name}` }).toString()
  const admin = new pg.Client({ connectionString: ADMIN_URL })
  await admin.connect()
  await admin.query(`create database ${name}`)
  if (migrate) await runMigrations(url, MIGRATIONS_DIR, quietLogger)
  return {
    url,
    async drop() {
      await admin.query(`drop database if exists ${name} with (force)`)
      await admin.end()
    },
  }
}
