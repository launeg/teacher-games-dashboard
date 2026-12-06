import type { RequestIdVariables } from 'hono/request-id'
import type { SignedInTeacher } from './auth/sessions'
import type { Logger } from './logger'

/** What every request handler can read with c.get(...). */
export type AppEnv = {
  Variables: RequestIdVariables & {
    /** Logger that already carries this request's ID and trace. Use it instead of console.log. */
    log: Logger
    /** The signed-in teacher. Set only on routes behind requireTeacher(). */
    teacher: SignedInTeacher
  }
}
