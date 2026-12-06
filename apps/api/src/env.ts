import type { RequestIdVariables } from 'hono/request-id'
import type { Logger } from './logger'

/** What every request handler can read with c.get(...). */
export type AppEnv = {
  Variables: RequestIdVariables & {
    /** Logger that already carries this request's ID and trace. Use it instead of console.log. */
    log: Logger
  }
}
