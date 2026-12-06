import { serve } from '@hono/node-server'
import { fileURLToPath } from 'node:url'
import { createApp } from './app'
import { oidcProvider } from './auth/identity'
import { loadConfig } from './config'
import { createDatabase } from './db/client'
import { runMigrations } from './db/migrate'
import { createLogger } from './logger'

const config = loadConfig()
const logger = createLogger({
  level: config.logLevel,
  base: { service: 'tgd-api', version: config.version, stage: config.stage },
})

// Bring the schema up to date before taking traffic. If this throws, the process exits,
// the startup probe fails, and Cloud Run keeps serving the previous revision.
// apps/api/drizzle: one level up from src/server.ts locally and from dist/server.js in the image.
try {
  await runMigrations(config.databaseUrl, fileURLToPath(new URL('../drizzle', import.meta.url)), logger)
} catch (err) {
  // One structured line (with the stack) that Cloud Logging and Error Reporting pick up.
  logger.error('migrations failed; not starting', { err })
  process.exit(1)
}
const database = createDatabase(config.databaseUrl)
const app = createApp({ config, logger, database, identity: oidcProvider(config.oidc) })

const server = serve({ fetch: app.fetch, port: config.port }, (info) => {
  logger.info('listening', { port: info.port })
})

// Cloud Run sends SIGTERM before stopping an instance and allows 10 seconds.
// Stop accepting connections, let in-flight requests finish, then exit.
function shutdown(signal: string) {
  logger.info('shutting down', { signal })
  const force = setTimeout(() => process.exit(1), 8_000)
  force.unref()
  server.close(async (err) => {
    await database.close().catch((closeErr: unknown) => logger.error('closing database failed', { err: closeErr }))
    if (err) logger.error('shutdown failed', { err })
    process.exit(err ? 1 : 0)
  })
}
process.on('SIGTERM', () => shutdown('SIGTERM'))
process.on('SIGINT', () => shutdown('SIGINT'))
