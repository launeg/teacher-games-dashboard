import { drizzle } from 'drizzle-orm/node-postgres'
import pg from 'pg'
import * as schema from './schema'

/** What routes need from the database. Tests pass a fake. */
export interface Database {
  /** Resolves if the database answers within the timeout; rejects otherwise. */
  ping(): Promise<void>
}

export interface DatabaseClient extends Database {
  /** Typed queries: `client.db.select().from(schema.classes)`. */
  db: ReturnType<typeof drizzle<typeof schema>>
  close(): Promise<void>
}

/**
 * Makes TLS check the server's certificate and hostname. Neon's URLs say sslmode=require,
 * which pg 8 treats as verify-full but pg 9 will treat as "encrypt, don't verify". Pinning
 * verify-full keeps an upgrade from silently weakening it. URLs without sslmode (the local
 * Docker database) are left alone.
 */
export function withVerifiedTls(url: string): string {
  const u = new URL(url)
  const mode = u.searchParams.get('sslmode')
  if (mode && mode !== 'disable') u.searchParams.set('sslmode', 'verify-full')
  return u.toString()
}

/**
 * Connects through Neon's pooler (PgBouncer). Each Cloud Run instance keeps a small pool;
 * PgBouncer shares Postgres connections across instances.
 */
export function createDatabase(url: string): DatabaseClient {
  const pool = new pg.Pool({
    connectionString: withVerifiedTls(url),
    max: 5,
    // Neon suspends idle computes; the first query after that can take about a second.
    connectionTimeoutMillis: 10_000,
    idleTimeoutMillis: 30_000,
  })
  return {
    db: drizzle(pool, { schema, casing: 'snake_case' }),
    async ping() {
      await pool.query({ text: 'select 1', query_timeout: 5_000 } as pg.QueryConfig)
    },
    close: () => pool.end(),
  }
}
