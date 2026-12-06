import type { LogLevel } from './config'

// Structured logs: one JSON object per line on stdout. Cloud Logging reads `severity`,
// `message`, `httpRequest` and the trace fields directly, so logs are searchable and
// grouped per request. Errors carry `stack_trace`, which Error Reporting picks up.

export type Fields = Record<string, unknown>

export interface Logger {
  debug(message: string, fields?: Fields): void
  info(message: string, fields?: Fields): void
  warn(message: string, fields?: Fields): void
  error(message: string, fields?: Fields): void
  /** A logger that adds `fields` to every line, e.g. the request ID. */
  child(fields: Fields): Logger
}

const RANK: Record<LogLevel, number> = { debug: 10, info: 20, warn: 30, error: 40 }
const SEVERITY: Record<LogLevel, string> = { debug: 'DEBUG', info: 'INFO', warn: 'WARNING', error: 'ERROR' }

export interface LoggerOptions {
  level: LogLevel
  base?: Fields
  write?: (line: string) => void
}

export function createLogger({ level, base = {}, write = (line) => process.stdout.write(`${line}\n`) }: LoggerOptions): Logger {
  const log = (lvl: LogLevel, message: string, fields: Fields = {}) => {
    if (RANK[lvl] < RANK[level]) return
    write(JSON.stringify({ severity: SEVERITY[lvl], message, ...base, ...serialize(fields) }))
  }
  return {
    debug: (m, f) => log('debug', m, f),
    info: (m, f) => log('info', m, f),
    warn: (m, f) => log('warn', m, f),
    error: (m, f) => log('error', m, f),
    child: (fields) => createLogger({ level, base: { ...base, ...fields }, write }),
  }
}

// Error objects stringify to "{}"; turn them into something readable.
function serialize(fields: Fields): Fields {
  const out: Fields = {}
  for (const [key, value] of Object.entries(fields)) {
    if (value instanceof Error) {
      out[key] = { name: value.name, message: value.message }
      out.stack_trace = value.stack
    } else {
      out[key] = value
    }
  }
  return out
}

/**
 * Fields that attach a log line to its request's trace in Cloud Trace.
 * Accepts the W3C `traceparent` header or Google's older `X-Cloud-Trace-Context`.
 */
export function traceFields(
  headers: { traceparent?: string | undefined; cloudTrace?: string | undefined },
  project: string | undefined,
): Fields {
  if (!project) return {}
  let traceId: string | undefined
  let spanId: string | undefined
  const w3c = headers.traceparent?.match(/^[\da-f]{2}-([\da-f]{32})-([\da-f]{16})-[\da-f]{2}$/)
  if (w3c) {
    traceId = w3c[1]
    spanId = w3c[2]
  } else {
    const legacy = headers.cloudTrace?.match(/^([\da-f]{32})(?:\/(\d+))?/)
    traceId = legacy?.[1]
    spanId = legacy?.[2]
  }
  if (!traceId) return {}
  return {
    'logging.googleapis.com/trace': `projects/${project}/traces/${traceId}`,
    ...(spanId ? { 'logging.googleapis.com/spanId': spanId } : {}),
  }
}
