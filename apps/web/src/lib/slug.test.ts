import { describe, expect, it } from 'vitest'
import { slugify } from './slug'

describe('slugify', () => {
  it('lowercases and joins words with dashes', () => {
    expect(slugify('Spanish 2 Period 3')).toBe('spanish-2-period-3')
  })

  it('collapses punctuation and trims leading/trailing dashes', () => {
    expect(slugify('  ¡Spanish 2 — Period 3!  ')).toBe('spanish-2-period-3')
  })

  // Known limitation, pinned so a future fix is a deliberate change:
  // accented letters are dropped, not converted.
  it('drops accented letters', () => {
    expect(slugify('Español')).toBe('espa-ol')
  })

  it('returns an empty string when nothing is usable', () => {
    expect(slugify('¡¿!?')).toBe('')
  })
})
