import { fold, type Item } from './lesson'

/**
 * How an answer compares with the item's answer.
 * - correct: right (case, spacing and punctuation don't matter).
 * - almost: right except for accent marks ("adios" for "adiós"). Count it as right for progress,
 *   but show the accented spelling: a slip, not a misunderstanding. Not used when the item
 *   sets accentsMatter, and never for ñ (a separate letter).
 * - incorrect: wrong. Show the explanation; never end the game over it.
 */
export type Verdict = 'correct' | 'almost' | 'incorrect'

/** What a student submitted: a choice index for multiple choice, otherwise typed text. */
export type Response = number | string

/** Checks a response. The host calls this, not the game, so every game scores the same way. */
export function checkAnswer(item: Item, response: Response): Verdict {
  switch (item.type) {
    case 'multiple_choice':
      return response === item.answer ? 'correct' : 'incorrect'
    case 'term':
      return compareText([item.answer, ...item.alsoAccepted], response, item.accentsMatter)
    case 'fill_blank':
      return compareText(item.answers, response, item.accentsMatter)
    case 'fraction': {
      const f = parseFraction(response)
      if (!f) return 'incorrect'
      // a/b == c/d  <=>  a*d == c*b (denominators are positive).
      return f.numerator * item.answer.denominator === item.answer.numerator * f.denominator ? 'correct' : 'incorrect'
    }
  }
}

function compareText(accepted: string[], response: Response, accentsMatter: boolean): Verdict {
  if (typeof response !== 'string') return 'incorrect'
  const r = fold(response)
  if (accepted.some((a) => fold(a) === r)) return 'correct'
  if (accentsMatter) return 'incorrect'
  if (accepted.some((a) => withoutAccents(a) === withoutAccents(response))) return 'almost'
  return 'incorrect'
}

/**
 * fold(), with accent marks (á é í ó ú ü) removed. ñ is kept: in Spanish it's a separate
 * letter, not n with an accent ("año" and "ano" are different words).
 */
export function withoutAccents(s: string): string {
  // Strip marks letter by letter so ñ survives.
  return Array.from(fold(s), (ch) => (ch === 'ñ' ? ch : ch.normalize('NFD').replace(/\p{Diacritic}/gu, ''))).join('')
}

/** "3/4", " -3 / 4 ", or a whole number "2". Null if it isn't one. */
export function parseFraction(response: Response): { numerator: number; denominator: number } | null {
  const text = typeof response === 'number' ? String(response) : response
  const m = /^\s*(-?\d+)\s*(?:\/\s*(\d+)\s*)?$/.exec(text)
  if (!m) return null
  const numerator = Number(m[1])
  const denominator = m[2] === undefined ? 1 : Number(m[2])
  return denominator === 0 ? null : { numerator, denominator }
}
