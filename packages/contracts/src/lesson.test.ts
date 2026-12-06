import { describe, expect, it } from 'vitest'
import { checkAnswer, Item, Lesson, parseFraction, SkillRef, withoutAccents } from './index'
import { mockLessons } from './mock'

const mc = { id: 'q', type: 'multiple_choice', skills: ['custom:s'], difficulty: 1, prompt: 'p', choices: ['a', 'b'], answer: 1 }
const lesson = (items: unknown[]) => ({
  id: 'l',
  version: 1,
  status: 'draft',
  title: 't',
  subject: 'spanish',
  objectives: ['o'],
  items,
})

describe('mock lessons', () => {
  it('are all valid, with unique lesson ids', () => {
    expect(mockLessons.map((l) => l.id)).toEqual(['spanish-el-la', 'spanish-greetings', 'fractions-of-a-whole'])
    expect(mockLessons.every((l) => l.status === 'draft')).toBe(true)
  })

  it('tag every item with known-framework skills (Common Core for math, custom for Spanish for now)', () => {
    const skills = mockLessons.flatMap((l) => l.items.flatMap((i) => i.skills))
    expect(skills.every((s) => SkillRef.safeParse(s).success)).toBe(true)
    expect(mockLessons[2]?.items.flatMap((i) => i.skills).every((s) => s.startsWith('ccss:'))).toBe(true)
  })

  it('use every item type', () => {
    const types = new Set(mockLessons.flatMap((l) => l.items.map((i) => i.type)))
    expect(types).toEqual(new Set(['multiple_choice', 'term', 'fill_blank', 'fraction']))
  })
})

describe('Lesson validation (catches authoring mistakes)', () => {
  it.each([
    ['a multiple-choice answer outside the choices', [{ ...mc, answer: 2 }], /index of one of the choices/],
    ['duplicate choices (ignoring case)', [{ ...mc, choices: ['El', 'el'] }], /different from each other/],
    ['duplicate item ids', [mc, mc], /duplicate item id "q"/],
    ['a fill-in-the-blank with no blank', [{ id: 'f', type: 'fill_blank', skills: ['custom:s'], difficulty: 1, text: 'no blank', answers: ['x'] }], /exactly one blank/],
    ['a fill-in-the-blank with two blanks', [{ id: 'f', type: 'fill_blank', skills: ['custom:s'], difficulty: 1, text: '___ y ___', answers: ['x'] }], /exactly one blank/],
    ['a zero denominator', [{ id: 'f', type: 'fraction', skills: ['custom:s'], difficulty: 1, prompt: 'p', answer: { numerator: 1, denominator: 0 } }], /denominator/],
    ['an unknown item type', [{ ...mc, type: 'essay' }], /type/],
    ['an item id with spaces', [{ ...mc, id: 'Has Space' }], /lowercase/],
    ['difficulty 4', [{ ...mc, difficulty: 4 }], /difficulty/],
    ['no skills', [{ ...mc, skills: [] }], /skills/],
    ['a skill without a framework', [{ ...mc, skills: ['noun-gender'] }], /<framework>:<code>/],
    ['a skill from an unknown framework', [{ ...mc, skills: ['gender:feminine'] }], /unknown skill framework/],
    ['a skill code with spaces', [{ ...mc, skills: ['custom:noun gender'] }], /<framework>:<code>/],
  ])('rejects %s', (_, items, message) => {
    const result = Lesson.safeParse(lesson(items))
    expect(result.success).toBe(false)
    expect(result.error?.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("\n")).toMatch(message)
  })

  it('rejects a lesson with no items or no objectives', () => {
    expect(Lesson.safeParse(lesson([])).success).toBe(false)
    expect(Lesson.safeParse({ ...lesson([mc]), objectives: [] }).success).toBe(false)
  })

  it('fills in defaults, e.g. alsoAccepted', () => {
    const term = Item.parse({ id: 't', type: 'term', skills: ['custom:s'], difficulty: 1, prompt: 'hello', answer: 'hola' })
    expect(term).toMatchObject({ alsoAccepted: [], accentsMatter: false })
  })
})

describe('checkAnswer', () => {
  const [elLa, greetings, fractions] = mockLessons
  const item = (lessonItems: readonly Item[] | undefined, id: string) => {
    const found = lessonItems?.find((i) => i.id === id)
    if (!found) throw new Error(`no item ${id}`)
    return found
  }

  it('multiple choice: only the right index counts', () => {
    const mesa = item(elLa?.items, 'mesa')
    expect(checkAnswer(mesa, 1)).toBe('correct')
    expect(checkAnswer(mesa, 0)).toBe('incorrect')
    expect(checkAnswer(mesa, 'la')).toBe('incorrect')
  })

  it('typed answers ignore case, spacing and Spanish punctuation', () => {
    const how = item(greetings?.items, 'how-are-you')
    expect(checkAnswer(how, '  cómo   ESTÁS ')).toBe('correct')
    expect(checkAnswer(how, '¿Cómo estás?')).toBe('correct')
  })

  it('a missing accent is "almost": a slip, not a wrong answer', () => {
    expect(checkAnswer(item(greetings?.items, 'goodbye'), 'adios')).toBe('almost')
    expect(checkAnswer(item(greetings?.items, 'how-are-you'), 'como estas')).toBe('almost')
  })

  it('ñ is a letter, not an accent: "ano" for "año" is wrong', () => {
    const year = item(greetings?.items, 'happy-new-year')
    expect(checkAnswer(year, 'feliz año nuevo')).toBe('correct')
    expect(checkAnswer(year, 'feliz ano nuevo')).toBe('incorrect')
    expect(withoutAccents('Señor Pérez')).toBe('señor perez')
  })

  it('when accents change the word (accentsMatter), a missing accent is wrong', () => {
    const yes = item(greetings?.items, 'yes')
    expect(checkAnswer(yes, 'Sí')).toBe('correct')
    expect(checkAnswer(yes, 'si')).toBe('incorrect')
    const blank = Item.parse({ id: 'b', type: 'fill_blank', skills: ['custom:s'], difficulty: 1, text: '___ es mi amigo.', answers: ['Él'], accentsMatter: true })
    expect(checkAnswer(blank, 'el')).toBe('incorrect')
  })

  it('accepts listed alternatives and blanks', () => {
    expect(checkAnswer(item(greetings?.items, 'goodbye'), 'Chao')).toBe('correct')
    expect(checkAnswer(item(greetings?.items, 'im-fine'), 'estoy')).toBe('correct')
    expect(checkAnswer(item(greetings?.items, 'im-fine'), 'soy')).toBe('incorrect')
    expect(checkAnswer(item(greetings?.items, 'im-fine'), 3)).toBe('incorrect')
  })

  it('fractions: equivalent fractions and whole numbers count', () => {
    const half = item(fractions?.items, 'half-of-four')
    expect(checkAnswer(half, '1/2')).toBe('correct')
    expect(checkAnswer(half, ' 2 / 4 ')).toBe('correct')
    expect(checkAnswer(half, '3/4')).toBe('incorrect')
    expect(checkAnswer(half, 'half')).toBe('incorrect')
  })
})

describe('parseFraction', () => {
  it.each([
    ['3/4', 3n, 4n],
    ['-3 / 4', -3n, 4n],
    ['2', 2n, 1n],
    [5, 5n, 1n],
    ['1 1/2', 3n, 2n],
    ['-1 1/2', -3n, 2n],
    ['0.5', 5n, 10n],
    ['.25', 25n, 100n],
    ['1,5', 15n, 10n], // decimal comma, as written in Spanish
  ] as const)('reads %s', (input, numerator, denominator) => expect(parseFraction(input)).toEqual({ numerator, denominator }))

  it.each(['1/0', '', 'a/b', '1/2/3', '1..5', '-', '.', '1234567890/2', '0.1234567', 1e21])('rejects %s', (input) =>
    expect(parseFraction(input)).toBeNull(),
  )
})

describe('review fixes', () => {
  const [, greetings, fractions] = mockLessons
  const find = (items: readonly Item[] | undefined, id: string) => items!.find((i) => i.id === id)!
  const half = find(fractions?.items, 'half-of-four')

  it('rejects key-mashed huge numbers instead of overflowing to "correct"', () => {
    const big = '9'.repeat(400)
    expect(checkAnswer(half, `${big}/${big}`)).toBe('incorrect')
    expect(checkAnswer(half, '50000000000000001/100000000000000000')).toBe('incorrect')
  })

  it('compares fractions exactly, with no rounding', () => {
    expect(checkAnswer(half, '499999999/999999998')).toBe('correct')
    expect(checkAnswer(half, '499999999/999999999')).toBe('incorrect')
  })

  it('accepts mixed numbers and exact decimals, but not rounded ones', () => {
    const threeHalves = Item.parse({ id: 'f', type: 'fraction', skills: ['custom:s'], difficulty: 1, prompt: 'p', answer: { numerator: 3, denominator: 2 } })
    expect(checkAnswer(threeHalves, '1 1/2')).toBe('correct')
    expect(checkAnswer(threeHalves, '1.5')).toBe('correct')
    expect(checkAnswer(half, '0.5')).toBe('correct')
    const third = Item.parse({ id: 't', type: 'fraction', skills: ['custom:s'], difficulty: 1, prompt: 'p', answer: { numerator: 1, denominator: 3 } })
    expect(checkAnswer(third, '0.33')).toBe('incorrect')
  })

  it('accepts other natural answers (alsoAccepted)', () => {
    expect(checkAnswer(find(greetings?.items, 'how-are-you'), '¿Qué tal?')).toBe('correct')
    expect(checkAnswer(find(greetings?.items, 'how-are-you'), 'como te va')).toBe('almost')
    expect(checkAnswer(find(greetings?.items, 'good-morning'), 'Buen día')).toBe('correct')
  })

  it('ignores curly quotes and guillemets from phone keyboards', () => {
    const term = Item.parse({ id: 't', type: 'term', skills: ['custom:s'], difficulty: 1, prompt: 'p', answer: "c'est" })
    expect(checkAnswer(term, 'c’est')).toBe('correct')
    expect(checkAnswer(term, '«c’est»')).toBe('correct')
  })

  it('treats any run of 3+ underscores as one blank', () => {
    const fb = (text: string) => Item.safeParse({ id: 'b', type: 'fill_blank', skills: ['custom:s'], difficulty: 1, text, answers: ['x'] }).success
    expect(fb('Yo ______ bien.')).toBe(true)
    expect(fb('Yo ___ bien.')).toBe(true)
    expect(fb('Yo __ bien.')).toBe(false)
    expect(fb('___ y ______')).toBe(false)
  })

  it('keeps choices that differ only by punctuation ("1.5" vs "15")', () => {
    const mc = { id: 'q', type: 'multiple_choice', skills: ['custom:s'], difficulty: 1, prompt: 'p', answer: 0 }
    expect(Item.safeParse({ ...mc, choices: ['1.5', '15'] }).success).toBe(true)
    expect(Item.safeParse({ ...mc, choices: ['El', ' el '] }).success).toBe(false)
  })
})
