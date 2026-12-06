import { describe, expect, it } from 'vitest'
import { createLogger, traceFields } from './logger'

function capture(level: 'debug' | 'info' | 'warn' | 'error' = 'debug') {
  const lines: Record<string, unknown>[] = []
  const logger = createLogger({ level, base: { service: 'test' }, write: (l) => lines.push(JSON.parse(l)) })
  return { logger, lines }
}

describe('createLogger', () => {
  it('writes one JSON line with Cloud Logging severity names', () => {
    const { logger, lines } = capture()
    logger.debug('d')
    logger.info('i', { n: 1 })
    logger.warn('w')
    logger.error('e')
    expect(lines.map((l) => l.severity)).toEqual(['DEBUG', 'INFO', 'WARNING', 'ERROR'])
    expect(lines[1]).toEqual({ severity: 'INFO', message: 'i', service: 'test', n: 1 })
  })

  it('drops lines below the configured level', () => {
    const { logger, lines } = capture('warn')
    logger.debug('no')
    logger.info('no')
    logger.warn('yes')
    expect(lines.map((l) => l.message)).toEqual(['yes'])
  })

  it('child loggers add their fields to every line', () => {
    const { logger, lines } = capture()
    logger.child({ requestId: 'r1' }).child({ user: 'u' }).info('hi')
    expect(lines[0]).toMatchObject({ service: 'test', requestId: 'r1', user: 'u' })
  })

  it('turns errors into a readable object plus a stack trace for Error Reporting', () => {
    const { logger, lines } = capture()
    logger.error('boom', { err: new TypeError('bad') })
    expect(lines[0]).toMatchObject({ err: { name: 'TypeError', message: 'bad' } })
    expect(lines[0]!.stack_trace).toContain('TypeError: bad')
  })

  it('writes to stdout by default', () => {
    const written: string[] = []
    const original = process.stdout.write.bind(process.stdout)
    process.stdout.write = ((chunk: string) => (written.push(chunk), true)) as typeof process.stdout.write
    try {
      createLogger({ level: 'info' }).info('to stdout')
    } finally {
      process.stdout.write = original
    }
    expect(JSON.parse(written[0]!)).toEqual({ severity: 'INFO', message: 'to stdout' })
  })
})

describe('traceFields', () => {
  const trace = '0af7651916cd43dd8448eb211c80319c'

  it('links to Cloud Trace from a W3C traceparent header', () => {
    expect(traceFields({ traceparent: `00-${trace}-b7ad6b7169203331-01` }, 'proj')).toEqual({
      'logging.googleapis.com/trace': `projects/proj/traces/${trace}`,
      'logging.googleapis.com/spanId': 'b7ad6b7169203331',
    })
  })

  it("falls back to Google's X-Cloud-Trace-Context header", () => {
    expect(traceFields({ cloudTrace: `${trace}/123;o=1` }, 'proj')).toEqual({
      'logging.googleapis.com/trace': `projects/proj/traces/${trace}`,
      'logging.googleapis.com/spanId': '123',
    })
    expect(traceFields({ cloudTrace: trace }, 'proj')).toEqual({
      'logging.googleapis.com/trace': `projects/proj/traces/${trace}`,
    })
  })

  it('adds nothing without a project, a header, or a valid trace ID', () => {
    expect(traceFields({ cloudTrace: `${trace}/1` }, undefined)).toEqual({})
    expect(traceFields({}, 'proj')).toEqual({})
    expect(traceFields({ traceparent: 'garbage', cloudTrace: 'also-garbage' }, 'proj')).toEqual({})
  })
})
