import type { LessonInput } from '../lesson'

// Skills are Common Core codes: 3.NF.A.1 understand a/b as a parts of size 1/b; 3.NF.A.3.b
// equivalent fractions; 4.NF.A.2 compare fractions with different numerators and denominators.
export const fractions: LessonInput = {
  id: 'fractions-of-a-whole',
  version: 1,
  status: 'draft',
  title: 'Fractions of a whole',
  subject: 'math',
  objectives: ['I can write the fraction of a shape or group', 'I can recognise equivalent fractions'],
  items: [
    {
      id: 'pizza-left',
      type: 'fraction',
      skills: ['ccss:3.NF.A.1'],
      difficulty: 1,
      prompt: 'A pizza has 8 slices. You eat 3. What fraction is left?',
      answer: { numerator: 5, denominator: 8 },
      explanation: '8 − 3 = 5 slices are left, out of 8: 5/8.',
    },
    {
      id: 'half-of-four',
      type: 'fraction',
      skills: ['ccss:3.NF.A.1', 'ccss:3.NF.A.3.b'],
      difficulty: 1,
      prompt: '2 of 4 squares are shaded. What fraction is shaded?',
      answer: { numerator: 2, denominator: 4 },
      explanation: '2/4 and 1/2 are the same amount; both are right.',
    },
    {
      id: 'equivalent-thirds',
      type: 'multiple_choice',
      skills: ['ccss:3.NF.A.3.b'],
      difficulty: 2,
      prompt: 'Which fraction is equal to 1/3?',
      choices: ['2/6', '2/3', '3/1', '1/6'],
      answer: 0,
      explanation: 'Multiply top and bottom by 2: 1/3 = 2/6.',
    },
    {
      id: 'bigger-fraction',
      type: 'multiple_choice',
      skills: ['ccss:4.NF.A.2'],
      difficulty: 2,
      prompt: 'Which is bigger?',
      choices: ['3/4', '2/3'],
      answer: 0,
      hint: 'Try giving them the same denominator: twelfths.',
      explanation: '3/4 = 9/12 and 2/3 = 8/12, so 3/4 is bigger.',
    },
    {
      id: 'group-of-marbles',
      type: 'fraction',
      skills: ['ccss:3.NF.A.1'],
      difficulty: 3,
      prompt: 'A bag has 12 marbles. 4 are red. What fraction are red?',
      answer: { numerator: 4, denominator: 12 },
      explanation: '4 out of 12 is 4/12, which is the same as 1/3.',
    },
  ],
}
