import { describe, expect, it } from 'vitest'
import { loadConfig } from './config'

describe('loadConfig', () => {
  it('uses safe local defaults when nothing is set', () => {
    expect(loadConfig({})).toEqual({
      port: 8080,
      stage: 'local',
      logLevel: 'info',
      version: 'local',
      gcpProject: undefined,
    })
  })

  it('reads every setting from the environment', () => {
    expect(
      loadConfig({ PORT: '9000', STAGE: 'prod', LOG_LEVEL: 'warn', APP_VERSION: 'abc123', GOOGLE_CLOUD_PROJECT: 'p' }),
    ).toEqual({ port: 9000, stage: 'prod', logLevel: 'warn', version: 'abc123', gcpProject: 'p' })
  })

  it('refuses to start with an invalid value, naming the setting', () => {
    expect(() => loadConfig({ PORT: 'eighty', STAGE: 'staging' })).toThrow(/Invalid configuration[\s\S]*PORT[\s\S]*STAGE/)
  })
})
