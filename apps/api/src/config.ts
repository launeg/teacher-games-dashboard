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
  // Postgres connection string. In Cloud Run it comes from Secret Manager (db-url-<stage>);
  // locally it defaults to the Docker Compose database (`npm run db:up`).
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }).optional(),
  // The website's address. The sign-in callback is built from it, and state-changing requests
  // must come from it (Origin header). Locally: the Vite dev server.
  PUBLIC_ORIGIN: z.url({ protocol: /^https?$/ }).default('http://localhost:5173'),
  // Who signs teachers in (OpenID Connect). Deployed: Google. Locally and in CI: the mock
  // provider from compose.yaml, which accepts any client ID and secret.
  OIDC_ISSUER: z.url({ protocol: /^https?$/ }).default('http://localhost:8089/default'),
  OIDC_CLIENT_ID: z.string().min(1).default('tgd-local'),
  OIDC_CLIENT_SECRET: z.string().min(1).default('local-secret'),
})

export type Stage = z.infer<typeof EnvSchema>['STAGE']
export type LogLevel = z.infer<typeof EnvSchema>['LOG_LEVEL']

export interface Config {
  port: number
  stage: Stage
  logLevel: LogLevel
  version: string
  gcpProject: string | undefined
  databaseUrl: string
  /** The website's origin, e.g. https://tgd-web-dev-….run.app. No trailing slash. */
  publicOrigin: string
  oidc: {
    issuer: string
    clientId: string
    clientSecret: string
    /** Only the local mock provider is plain http; deployed stages must use https. */
    allowInsecure: boolean
  }
}

/** The only identity provider a deployed API may use. */
export const GOOGLE_ISSUER = 'https://accounts.google.com'

/** The Docker Compose database (compose.yaml). Only used when STAGE is local or test. */
export const LOCAL_DATABASE_URL = 'postgres://tgd:tgd@127.0.0.1:55432/tgd'
const DEPLOYED: readonly Stage[] = ['dev', 'beta', 'prod']

export function loadConfig(env: Record<string, string | undefined> = process.env): Config {
  const result = EnvSchema.safeParse(env)
  if (!result.success) {
    throw new Error(`Invalid configuration:\n${z.prettifyError(result.error)}`)
  }
  const e = result.data
  // A deployed API must never quietly fall back to a local default, or sign people in through
  // anything but Google.
  if (DEPLOYED.includes(e.STAGE)) {
    const problems = [
      !e.DATABASE_URL && 'DATABASE_URL is required',
      !env.OIDC_CLIENT_ID && 'OIDC_CLIENT_ID is required',
      !env.OIDC_CLIENT_SECRET && 'OIDC_CLIENT_SECRET is required',
      !env.PUBLIC_ORIGIN && 'PUBLIC_ORIGIN is required',
      env.PUBLIC_ORIGIN && !e.PUBLIC_ORIGIN.startsWith('https://') && 'PUBLIC_ORIGIN must be https',
      e.OIDC_ISSUER !== GOOGLE_ISSUER && `OIDC_ISSUER must be ${GOOGLE_ISSUER}`,
    ].filter(Boolean)
    if (problems.length) {
      throw new Error(`Invalid configuration:\n${problems.map((p) => `${p} when STAGE is ${e.STAGE}`).join('\n')}`)
    }
  }
  return {
    port: e.PORT,
    stage: e.STAGE,
    logLevel: e.LOG_LEVEL,
    version: e.APP_VERSION,
    gcpProject: e.GOOGLE_CLOUD_PROJECT,
    databaseUrl: e.DATABASE_URL ?? LOCAL_DATABASE_URL,
    publicOrigin: new URL(e.PUBLIC_ORIGIN).origin,
    oidc: {
      issuer: e.OIDC_ISSUER,
      clientId: e.OIDC_CLIENT_ID,
      clientSecret: e.OIDC_CLIENT_SECRET,
      allowInsecure: !DEPLOYED.includes(e.STAGE),
    },
  }
}
