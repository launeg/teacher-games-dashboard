import { describe, expect, it } from 'vitest'
import { LOCAL_DATABASE_URL, loadConfig } from './config'

describe('loadConfig', () => {
  it('uses safe local defaults when nothing is set', () => {
    expect(loadConfig({})).toEqual({
      port: 8080,
      stage: 'local',
      logLevel: 'info',
      version: 'local',
      gcpProject: undefined,
      databaseUrl: LOCAL_DATABASE_URL,
    })
  })

  it('reads every setting from the environment', () => {
    expect(
      loadConfig({
        PORT: '9000',
        STAGE: 'prod',
        LOG_LEVEL: 'warn',
        APP_VERSION: 'abc123',
        GOOGLE_CLOUD_PROJECT: 'p',
        DATABASE_URL: 'postgresql://u:pw@db.example/tgd?sslmode=require',
      }),
    ).toEqual({
      port: 9000,
      stage: 'prod',
      logLevel: 'warn',
      version: 'abc123',
      gcpProject: 'p',
      databaseUrl: 'postgresql://u:pw@db.example/tgd?sslmode=require',
    })
  })

  it.each(['dev', 'beta', 'prod'])('requires DATABASE_URL in %s, never falling back to the local database', (STAGE) => {
    expect(() => loadConfig({ STAGE })).toThrow(/DATABASE_URL is required when STAGE is/)
  })

  it('rejects a DATABASE_URL that is not a Postgres URL', () => {
    expect(() => loadConfig({ DATABASE_URL: 'mysql://u@h/db' })).toThrow(/DATABASE_URL/)
  })

  it('refuses to start with an invalid value, naming the setting', () => {
    expect(() => loadConfig({ PORT: 'eighty', STAGE: 'staging' })).toThrow(/Invalid configuration[\s\S]*PORT[\s\S]*STAGE/)
  })
})
