import { fold, type Item } from './lesson'

/**
 * How an answer compares with the item's answer.
 * - correct: right (case, spacing and punctuation don't matter).
 * - almost: right except for accents ("adios" for "adiós"). Count it as right for progress,
 *   but show the accented spelling: a slip, not a misunderstanding.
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
      return compareText([item.answer, ...item.alsoAccepted], response)
    case 'fill_blank':
      return compareText(item.answers, response)
    case 'fraction': {
      const f = parseFraction(response)
      if (!f) return 'incorrect'
      // a/b == c/d  <=>  a*d == c*b (denominators are positive).
      return f.numerator * item.answer.denominator === item.answer.numerator * f.denominator ? 'correct' : 'incorrect'
    }
  }
}

function compareText(accepted: string[], response: Response): Verdict {
  if (typeof response !== 'string') return 'incorrect'
  const r = fold(response)
  if (accepted.some((a) => fold(a) === r)) return 'correct'
  const noAccents = (s: string) => fold(s).normalize('NFD').replace(/\p{Diacritic}/gu, '')
  if (accepted.some((a) => noAccents(a) === noAccents(response))) return 'almost'
  return 'incorrect'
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
