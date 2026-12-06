import { z } from 'zod'

// Every setting comes from environment variables, checked once at startup.
// A missing or malformed value stops the process with a clear message instead of
// failing later on the first request that needs it.
const EnvSchema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(8080),
  STAGE: z.enum(['local', 'test', 'dev', 'beta', 'prod']).default('local'),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
  // Set at image build time (the git commit), so logs and /api/health say what's running.
  APP_VERSION: z.string().min(1).default('local'),
  // Lets log lines link to Cloud Trace. Unset locally.
  GOOGLE_CLOUD_PROJECT: z.string().min(1).optional(),
})

export type Stage = z.infer<typeof EnvSchema>['STAGE']
export type LogLevel = z.infer<typeof EnvSchema>['LOG_LEVEL']

export interface Config {
  port: number
  stage: Stage
  logLevel: LogLevel
  version: string
  gcpProject: string | undefined
}

export function loadConfig(env: Record<string, string | undefined> = process.env): Config {
  const result = EnvSchema.safeParse(env)
  if (!result.success) {
    throw new Error(`Invalid configuration:\n${z.prettifyError(result.error)}`)
  }
  const e = result.data
  return {
    port: e.PORT,
    stage: e.STAGE,
    logLevel: e.LOG_LEVEL,
    version: e.APP_VERSION,
    gcpProject: e.GOOGLE_CLOUD_PROJECT,
  }
}
