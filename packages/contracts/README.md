# `@tgd/contracts`

Shared data shapes, validated with [Zod](https://zod.dev). Used by the website, the API and games.

> **Draft.** The lesson format will change after Laura's interview with her dad (our first teacher) about how he plans lessons. Laura owns it.

```ts
import { Lesson, checkAnswer, mockLessons } from '@tgd/contracts'

const lesson = Lesson.parse(json)          // throws, naming the field, if anything is wrong
checkAnswer(lesson.items[0], 'adios')      // 'correct' | 'almost' | 'incorrect'
```

## Lessons

A lesson has goals in the teacher's words (`objectives`) and a list of `items`. Each item has a stable `id`, the `skills` it practises, a `difficulty` from 1 to 3, and an optional `hint` and `explanation`.

| Item type | Student does | Right answer |
|---|---|---|
| `multiple_choice` | picks one of 2–6 choices | the choice at index `answer` |
| `term` | types a word or phrase (vocabulary) | `answer` or anything in `alsoAccepted` |
| `fill_blank` | types the missing word in a sentence with `___` | anything in `answers` |
| `fraction` | types a fraction like `3/4` | any equivalent fraction |

More types will come (listening, matching, ordering, speaking).

## Checking answers

`checkAnswer` is the one place answers are judged, so every game scores the same way:

- **correct:** right. Case, extra spaces and punctuation (`¿ ? ¡ !`) don't matter.
- **almost:** right except for accents (`adios` for `adiós`). Count it toward progress and show the correct spelling: it's a slip, not a misunderstanding.
- **incorrect:** wrong. Show the `explanation`. Games never end because of a wrong answer.

## Mock lessons

`mockLessons`: three hard-coded examples until lessons are stored in the database. "¿El o la?" (multiple choice), "Saludos" (vocabulary and fill-in-the-blank, with accents) and "Fractions of a whole" (math, so the format isn't Spanish-only).

```bash
npm test -w @tgd/contracts
npm run coverage -w @tgd/contracts
```
