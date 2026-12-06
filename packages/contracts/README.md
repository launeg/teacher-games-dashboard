# `@tgd/contracts`

Shared data shapes, validated with [Zod](https://zod.dev). Used by the website, the API and games.

> **Draft.** The lesson format will change after Laura's interview with her dad (our first teacher) about how he plans lessons. Laura owns it.

```ts
import { Lesson, checkAnswer } from '@tgd/contracts'
import { mockLessons } from '@tgd/contracts/mock'   // separate entry point, so apps don't bundle mocks by accident

const lesson = Lesson.parse(json)          // throws, naming the field, if anything is wrong
checkAnswer(lesson.items[0], 'adios')      // 'correct' | 'almost' | 'incorrect'
```

## Lessons

A lesson has goals in the teacher's words (`objectives`) and a list of `items`. Each item has a stable `id`, the `skills` it practises (like `ccss:3.NF.A.1` or `custom:noun-gender`), a `difficulty` from 1 to 3, and an optional `hint` and `explanation`.

| Item type | Student does | Right answer |
|---|---|---|
| `multiple_choice` | picks one of 2–6 choices | the choice at index `answer` |
| `term` | types a word or phrase (vocabulary) | `answer` or anything in `alsoAccepted` (see `accentsMatter`) |
| `fill_blank` | types the missing word in a sentence with a blank (3 or more underscores, `___`) | anything in `answers` (see `accentsMatter`) |
| `fraction` | types a fraction (`3/4`), mixed number (`1 1/2`) or exact decimal (`0.5`) | any equivalent value; `0.33` is not `1/3` |

More types will come (listening, matching, ordering, speaking).

## Checking answers

`checkAnswer` is the one place answers are judged, so every game scores the same way:

- **correct:** right. Case, extra spaces and punctuation (`¿ ? ¡ !`, and curly quotes from phone keyboards) don't matter.
- **almost:** right except for accent marks (`adios` for `adiós`). Count it toward progress and show the correct spelling: it's a slip, not a misunderstanding.
  - Never for **ñ**: it's a separate letter (`ano` for `año` is wrong).
  - Never when the item sets **`accentsMatter: true`**, for words where the accent changes the meaning: `sí`/`si`, `él`/`el`, `está`/`esta`, `tú`/`tu`.
- **incorrect:** wrong. Show the `explanation`. Games never end because of a wrong answer.

**Where to check:** checking in the browser is fine for practice games, but the answers are then in the browser, where a student could read them. Anything graded must be checked on the server.

Always validate with `Item` or `Lesson`, never a single item type's schema: those add the cross-field checks (for example, that a multiple-choice answer is one of the choices). The per-type schemas aren't exported for that reason.

## Not decided yet

- **Which skills exist.** Skills are written `<framework>:<code>`, from a known framework: `ccss` (Common Core), `actfl`, `cefr`, `pcic` (Instituto Cervantes curriculum) or `custom` (the teacher's own, when no standard fits). The format is checked now. A **skills registry** (its own PR) will list each framework's codes and check them. Teachers will pick a framework per class, choose skills from it (AI suggests, teacher confirms), and fall back to custom skills, which can be linked to a standard later. The mock lessons use Common Core for math and `custom:` for Spanish until we know which standard her dad's district uses.

## Mock lessons

`mockLessons` (from `@tgd/contracts/mock`): three hard-coded examples until lessons are stored in the database. "¿El o la?" (multiple choice), "Saludos" (vocabulary and fill-in-the-blank, with accents) and "Fractions of a whole" (math, so the format isn't Spanish-only).

```bash
npm test -w @tgd/contracts
npm run coverage -w @tgd/contracts
```
