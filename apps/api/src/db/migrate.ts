import { drizzle } from 'drizzle-orm/node-postgres'
import { migrate } from 'drizzle-orm/node-postgres/migrator'
import pg from 'pg'
import type { Logger } from '../logger'
import { withVerifiedTls } from './client'

/** Any fixed number; every API instance uses the same one so only one migrates at a time. */
const MIGRATION_LOCK_ID = 7_340_213

/**
 * Neon's pooled hostnames contain "-pooler". Migrations need a direct connection: the lock
 * below lasts a whole session, which a transaction-mode pooler doesn't keep.
 */
export function directUrl(url: string): string {
  const u = new URL(url)
  u.hostname = u.hostname.replace(/-pooler(?=\.|$)/, '')
  return u.toString()
}

/**
 * Applies any pending migrations, then returns. Runs at API startup, before the server
 * listens. Instances starting together take turns on a Postgres advisory lock; the ones
 * that go second find nothing left to do. If a migration fails, startup fails, and Cloud
 * Run keeps serving the previous revision.
 */
export async function runMigrations(
  url: string,
  folder: string,
  log: Logger,
  { attempts = 5, retryDelayMs = 2_000 } = {},
): Promise<void> {
  const client = await connectWithRetry(
    () => new pg.Client({ connectionString: withVerifiedTls(directUrl(url)), connectionTimeoutMillis: 10_000 }),
    attempts,
    retryDelayMs,
    log,
  )
  try {
    const started = performance.now()
    await client.query('select pg_advisory_lock($1)', [MIGRATION_LOCK_ID])
    try {
      await migrate(drizzle(client), { migrationsFolder: folder })
    } finally {
      await client.query('select pg_advisory_unlock($1)', [MIGRATION_LOCK_ID])
    }
    log.info('migrations applied', { durationMs: Math.round(performance.now() - started) })
  } finally {
    await client.end()
  }
}

/**
 * The database may not be accepting connections yet when the API starts: a container still
 * initializing, or a brief network blip. Retry the first connection a few times before giving up.
 */
async function connectWithRetry(
  makeClient: () => pg.Client,
  attempts: number,
  delayMs: number,
  log: Logger,
): Promise<pg.Client> {
  for (let attempt = 1; ; attempt++) {
    const client = makeClient()
    try {
      await client.connect()
      return client
    } catch (err) {
      await client.end().catch(() => {})
      if (attempt >= attempts) throw err
      log.warn('database not reachable yet; retrying', { attempt, err })
      await new Promise((resolve) => setTimeout(resolve, delayMs))
    }
  }
}
