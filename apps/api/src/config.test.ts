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
      publicOrigin: 'http://localhost:5173',
      oidc: { issuer: 'http://localhost:8089/default', clientId: 'tgd-local', clientSecret: 'local-secret', allowInsecure: true },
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
        PUBLIC_ORIGIN: 'https://web.example/',
        OIDC_ISSUER: 'https://accounts.google.com',
        OIDC_CLIENT_ID: 'id.apps.googleusercontent.com',
        OIDC_CLIENT_SECRET: 'secret',
      }),
    ).toEqual({
      port: 9000,
      stage: 'prod',
      logLevel: 'warn',
      version: 'abc123',
      gcpProject: 'p',
      databaseUrl: 'postgresql://u:pw@db.example/tgd?sslmode=require',
      publicOrigin: 'https://web.example',
      oidc: { issuer: 'https://accounts.google.com', clientId: 'id.apps.googleusercontent.com', clientSecret: 'secret', allowInsecure: false },
    })
  })

  const deployed = {
    DATABASE_URL: 'postgresql://u:pw@db.example/tgd',
    PUBLIC_ORIGIN: 'https://web.example',
    OIDC_ISSUER: 'https://accounts.google.com',
    OIDC_CLIENT_ID: 'id',
    OIDC_CLIENT_SECRET: 'secret',
  }

  it.each(['dev', 'beta', 'prod'])('in %s, requires every deployed setting, never falling back to local defaults', (STAGE) => {
    expect(() => loadConfig({ STAGE })).toThrow(
      /DATABASE_URL is required[\s\S]*OIDC_CLIENT_ID is required[\s\S]*OIDC_CLIENT_SECRET is required[\s\S]*PUBLIC_ORIGIN is required[\s\S]*OIDC_ISSUER must be https:\/\/accounts.google.com/,
    )
    expect(() => loadConfig({ STAGE, ...deployed })).not.toThrow()
  })

  it('a deployed API can only sign people in through Google, over https', () => {
    expect(() => loadConfig({ STAGE: 'prod', ...deployed, OIDC_ISSUER: 'http://localhost:8089/default' })).toThrow(/OIDC_ISSUER must be/)
    expect(() => loadConfig({ STAGE: 'prod', ...deployed, PUBLIC_ORIGIN: 'http://web.example' })).toThrow(/PUBLIC_ORIGIN must be https/)
    expect(loadConfig({ STAGE: 'prod', ...deployed }).oidc.allowInsecure).toBe(false)
    expect(loadConfig({ STAGE: 'test' }).oidc.allowInsecure).toBe(true)
  })

  it('rejects a DATABASE_URL that is not a Postgres URL', () => {
    expect(() => loadConfig({ DATABASE_URL: 'mysql://u@h/db' })).toThrow(/DATABASE_URL/)
  })

  it('refuses to start with an invalid value, naming the setting', () => {
    expect(() => loadConfig({ PORT: 'eighty', STAGE: 'staging' })).toThrow(/Invalid configuration[\s\S]*PORT[\s\S]*STAGE/)
  })
})
