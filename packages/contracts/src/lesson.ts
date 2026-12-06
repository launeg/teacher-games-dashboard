import { z } from 'zod'

// DRAFT lesson contract. This is the shape a lesson takes everywhere: written by a teacher or
// drafted by AI, stored by the API, and played by games. It will change after Laura's
// interview with her dad (our first teacher) about how he plans lessons; until then, treat
// every field as provisional. Laura owns this contract.
//
// Design rules:
// - Items have stable IDs, so stats ("40% got this wrong") survive edits and reordering.
// - Games get items through the host and the host checks answers (checkAnswer), so a game
//   can't miscount, and every game scores the same way.
// - Learn, don't fail: every item can carry a hint and an explanation to show after answering.

const Id = z
  .string()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'lowercase letters, digits and single dashes, e.g. "el-mesa"')
  .max(64)

const NonEmpty = z.string().trim().min(1)

/**
 * Skill frameworks a skill can come from. Adding one is a line here (plus its skill list,
 * once the registry exists).
 * - ccss: Common Core State Standards (math), e.g. "ccss:3.NF.A.1"
 * - actfl: ACTFL proficiency levels and Can-Do statements (US world languages)
 * - cefr: Common European Framework of Reference for languages (A1–C2)
 * - pcic: Plan Curricular del Instituto Cervantes (Spanish, organised by CEFR level)
 * - custom: a teacher's own skill, for when no standard fits. Can be linked to one later.
 */
export const SKILL_FRAMEWORKS = ['ccss', 'actfl', 'cefr', 'pcic', 'custom'] as const
export type SkillFramework = (typeof SKILL_FRAMEWORKS)[number]

/**
 * A skill reference: "<framework>:<code>", e.g. "ccss:3.NF.A.3" or "custom:noun-gender".
 * The format is checked here; whether the code exists in its framework is checked by the
 * skills registry (coming later).
 */
export const SkillRef = z
  .string()
  .max(100)
  .regex(/^[a-z]+:\S+$/, 'a skill looks like "<framework>:<code>", e.g. "ccss:3.NF.A.1" or "custom:noun-gender"')
  .refine((ref) => (SKILL_FRAMEWORKS as readonly string[]).includes(ref.split(':')[0] ?? ''), {
    message: `unknown skill framework; use one of: ${SKILL_FRAMEWORKS.join(', ')}`,
  })

// The per-type schemas below are deliberately not exported: always validate with Item (or
// Lesson), which adds the cross-field checks (e.g. a multiple-choice answer must exist).

/** Fields every item has, whatever its type. */
const ItemBase = z.object({
  id: Id,
  /** What the item practises (SkillRef), for stats and adaptive difficulty. */
  skills: z.array(SkillRef).min(1),
  /** 1 easiest to 3 hardest. Games use it to adapt: easier after misses, harder after streaks. */
  difficulty: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  /** Offered when a student is stuck, before they answer. */
  hint: NonEmpty.optional(),
  /** Shown after answering, right or wrong. */
  explanation: NonEmpty.optional(),
})

/** Pick one of several options. */
const MultipleChoiceItem = ItemBase.extend({
  type: z.literal('multiple_choice'),
  prompt: NonEmpty,
  choices: z.array(NonEmpty).min(2).max(6),
  /** Index into choices. */
  answer: z.int().min(0),
})

/**
 * Set when the accent changes the word, so a missing accent is wrong, not "almost":
 * sí (yes) vs si (if), él (he) vs el (the), está (is) vs esta (this).
 */
const AccentsMatter = z.boolean().default(false)

/** A term and its meaning (vocabulary). Typed answers; games may also turn it into matching. */
const TermItem = ItemBase.extend({
  type: z.literal('term'),
  /** What the student sees, e.g. "hello". */
  prompt: NonEmpty,
  /** The expected answer, e.g. "hola". */
  answer: NonEmpty,
  /** Other answers that count as fully right, e.g. "buenas" for "hello". */
  alsoAccepted: z.array(NonEmpty).default([]),
  accentsMatter: AccentsMatter,
})

/** A run of 3 or more underscores is one blank: "___" and "______" are the same. */
export const BLANK = /_{3,}/g

/** A sentence with one blank, written as 3 or more underscores ("___"). */
const FillBlankItem = ItemBase.extend({
  type: z.literal('fill_blank'),
  text: NonEmpty.refine((t) => (t.match(BLANK) ?? []).length === 1, 'must contain exactly one blank ("___")'),
  /** Every answer that counts as right. */
  answers: z.array(NonEmpty).min(1),
  accentsMatter: AccentsMatter,
})

/** A fraction answer. Equivalent fractions (2/4 for 1/2) count as right. */
const FractionItem = ItemBase.extend({
  type: z.literal('fraction'),
  prompt: NonEmpty,
  answer: z.object({ numerator: z.int(), denominator: z.int().min(1) }),
})

export const Item = z
  .discriminatedUnion('type', [MultipleChoiceItem, TermItem, FillBlankItem, FractionItem])
  .superRefine((item, ctx) => {
    if (item.type === 'multiple_choice') {
      if (item.answer >= item.choices.length) {
        ctx.addIssue({ code: 'custom', path: ['answer'], message: 'answer must be the index of one of the choices' })
      }
      // Case and spacing only: punctuation matters in choices ("1.5" and "15" are different).
      const same = (c: string) => c.toLocaleLowerCase('es').replace(/\s+/g, ' ').trim()
      if (new Set(item.choices.map(same)).size !== item.choices.length) {
        ctx.addIssue({ code: 'custom', path: ['choices'], message: 'choices must be different from each other' })
      }
    }
  })

export const Lesson = z
  .object({
    id: Id,
    /** Increases on every published change. Results record which version a student played. */
    version: z.int().min(1),
    status: z.enum(['draft', 'published']),
    title: NonEmpty,
    /** e.g. "spanish", "math". Free text for now; may become a fixed list. */
    subject: NonEmpty,
    /** Language of the content being learned (BCP 47), e.g. "es". Absent for math. */
    language: z.string().regex(/^[a-z]{2,3}(-[A-Z]{2})?$/).optional(),
    /** "Can do" goals in the teacher's words, e.g. "I can pick el or la for common nouns". */
    objectives: z.array(NonEmpty).min(1),
    items: z.array(Item).min(1),
  })
  .superRefine((lesson, ctx) => {
    const seen = new Set<string>()
    lesson.items.forEach((item, i) => {
      if (seen.has(item.id)) {
        ctx.addIssue({ code: 'custom', path: ['items', i, 'id'], message: `duplicate item id "${item.id}"` })
      }
      seen.add(item.id)
    })
  })

export type MultipleChoiceItem = z.infer<typeof MultipleChoiceItem>
export type TermItem = z.infer<typeof TermItem>
export type FillBlankItem = z.infer<typeof FillBlankItem>
export type FractionItem = z.infer<typeof FractionItem>
export type Item = z.infer<typeof Item>
export type SkillRef = z.infer<typeof SkillRef>
/** A lesson as written (defaults not yet applied). Use Lesson.parse() to get a Lesson. */
export type LessonInput = z.input<typeof Lesson>
export type Lesson = z.infer<typeof Lesson>

/** Case-, space- and punctuation-insensitive form used to compare typed answers. */
export function fold(s: string): string {
  return s
    .normalize('NFC')
    .toLocaleLowerCase('es')
    // Includes curly quotes and guillemets: phone keyboards type ’ for '.
    .replace(/[¿?¡!.,;:"'’‘“”«»]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}
