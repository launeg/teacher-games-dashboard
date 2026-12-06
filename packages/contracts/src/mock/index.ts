import { Lesson } from '../lesson'
import { fractions } from './fractions'
import { spanishElLa } from './spanish-el-la'
import { spanishGreetings } from './spanish-greetings'

/**
 * Hard-coded example lessons until lessons are stored in the database. Parsed here, so an
 * invalid mock fails at import (and in tests) rather than in a game.
 */
export const mockLessons: readonly Lesson[] = [spanishElLa, spanishGreetings, fractions].map((l) => Lesson.parse(l))
