import { serve } from '@hono/node-server'
import { createApp } from './app'
import { loadConfig } from './config'
import { createLogger } from './logger'

const config = loadConfig()
const logger = createLogger({
  level: config.logLevel,
  base: { service: 'tgd-api', version: config.version, stage: config.stage },
})
const app = createApp({ config, logger })

const server = serve({ fetch: app.fetch, port: config.port }, (info) => {
  logger.info('listening', { port: info.port })
})

// Cloud Run sends SIGTERM before stopping an instance and allows 10 seconds.
// Stop accepting connections, let in-flight requests finish, then exit.
function shutdown(signal: string) {
  logger.info('shutting down', { signal })
  const force = setTimeout(() => process.exit(1), 8_000)
  force.unref()
  server.close((err) => {
    if (err) logger.error('shutdown failed', { err })
    process.exit(err ? 1 : 0)
  })
}
process.on('SIGTERM', () => shutdown('SIGTERM'))
process.on('SIGINT', () => shutdown('SIGINT'))
