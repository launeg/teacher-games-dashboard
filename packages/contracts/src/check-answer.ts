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
      // a/b == c/d  <=>  a*d == c*b (denominators are positive). BigInt: exact for any size.
      const { numerator, denominator } = item.answer
      return f.numerator * BigInt(denominator) === BigInt(numerator) * f.denominator ? 'correct' : 'incorrect'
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

/** Longest whole-number part we read. Longer input is a typo or a key-mash, not an answer. */
const MAX_DIGITS = 9
/** Most decimal places we read ("0.125" has 3). */
const MAX_DECIMALS = 6

/**
 * Reads a typed number as an exact fraction (BigInt, so nothing overflows or rounds):
 * "3/4", "-3 / 4", a whole number "2", a mixed number "1 1/2" (= 3/2), or a decimal "0.5"
 * (= 5/10; only exact decimals match, so 0.33 is not 1/3). Null if it isn't one of those.
 */
export function parseFraction(response: Response): { numerator: bigint; denominator: bigint } | null {
  const text = (typeof response === 'number' ? String(response) : response).trim()
  const d = `\\d{1,${MAX_DIGITS}}`
  let m: RegExpExecArray | null

  // Fraction, optionally after a whole number: "3/4", "-3/4", "1 1/2", "-1 1/2".
  if ((m = new RegExp(`^(-)?\\s*(?:(${d})\\s+)?(${d})\\s*/\\s*(${d})$`).exec(text))) {
    const [, minus, whole, num, den] = m
    const denominator = BigInt(den!)
    if (denominator === 0n) return null
    const magnitude = BigInt(whole ?? '0') * denominator + BigInt(num!)
    return { numerator: minus ? -magnitude : magnitude, denominator }
  }
  // Whole number or decimal: "2", "-2", "0.5", ".5".
  if ((m = new RegExp(`^(-)?\\s*(${d})?(?:[.,](\\d{1,${MAX_DECIMALS}}))?$`).exec(text))) {
    const [, minus, whole, decimals] = m
    if (whole === undefined && decimals === undefined) return null
    const denominator = 10n ** BigInt(decimals?.length ?? 0)
    const magnitude = BigInt(whole ?? '0') * denominator + BigInt(decimals ?? '0')
    return { numerator: minus ? -magnitude : magnitude, denominator }
  }
  return null
}
