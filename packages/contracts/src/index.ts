export { BLANK, Item, Lesson, SKILL_FRAMEWORKS, SkillRef, fold } from './lesson'
export type { FillBlankItem, FractionItem, LessonInput, MultipleChoiceItem, SkillFramework, TermItem } from './lesson'
export { checkAnswer, parseFraction, withoutAccents } from './check-answer'
export type { Response, Verdict } from './check-answer'
// Mock lessons are a separate entry point, so apps don't bundle them by accident:
//   import { mockLessons } from '@tgd/contracts/mock'
