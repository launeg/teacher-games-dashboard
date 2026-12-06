import { describe, expect, it } from 'vitest'
import { checkAnswer, Item, Lesson, mockLessons, parseFraction, SkillRef, withoutAccents } from './index'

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
    ['a fill-in-the-blank with no blank', [{ id: 'f', type: 'fill_blank', skills: ['custom:s'], difficulty: 1, text: 'no blank', answers: ['x'] }], /exactly one "___"/],
    ['a fill-in-the-blank with two blanks', [{ id: 'f', type: 'fill_blank', skills: ['custom:s'], difficulty: 1, text: '___ y ___', answers: ['x'] }], /exactly one "___"/],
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
    ['3/4', { numerator: 3, denominator: 4 }],
    ['-3 / 4', { numerator: -3, denominator: 4 }],
    ['2', { numerator: 2, denominator: 1 }],
    [5, { numerator: 5, denominator: 1 }],
  ])('reads %s', (input, expected) => expect(parseFraction(input)).toEqual(expected))

  it.each(['1/0', '1.5', '', 'a/b', '1/2/3'])('rejects %s', (input) => expect(parseFraction(input)).toBeNull())
})
