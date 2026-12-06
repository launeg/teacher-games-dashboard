import type { LessonInput } from '../lesson'

const noun = (id: string, word: string, answer: 0 | 1, difficulty: 1 | 2 | 3, explanation: string) => ({
  id,
  type: 'multiple_choice' as const,
  skills: [answer === 0 ? 'gender:masculine' : 'gender:feminine'],
  difficulty,
  prompt: `___ ${word}`,
  choices: ['el', 'la'],
  answer,
  explanation,
})

export const spanishElLa: LessonInput = {
  id: 'spanish-el-la',
  version: 1,
  status: 'draft',
  title: '¿El o la?',
  subject: 'spanish',
  language: 'es',
  objectives: ['I can pick el or la for common nouns', 'I can spot the common exceptions'],
  items: [
    noun('libro', 'libro', 0, 1, 'Most nouns ending in -o are masculine: el libro.'),
    noun('mesa', 'mesa', 1, 1, 'Most nouns ending in -a are feminine: la mesa.'),
    noun('ventana', 'ventana', 1, 1, 'Ends in -a, so feminine: la ventana.'),
    noun('perro', 'perro', 0, 1, 'Ends in -o, so masculine: el perro.'),
    noun('cancion', 'canción', 1, 2, 'Nouns ending in -ción are feminine: la canción.'),
    noun('ciudad', 'ciudad', 1, 2, 'Nouns ending in -dad are feminine: la ciudad.'),
    { ...noun('dia', 'día', 0, 3, 'An exception: día ends in -a but is masculine. El día.'), hint: 'Think "buenos días".' },
    { ...noun('mano', 'mano', 1, 3, 'An exception: mano ends in -o but is feminine. La mano.'), skills: ['gender:feminine', 'gender:exception'] },
    { ...noun('mapa', 'mapa', 0, 3, 'An exception: mapa ends in -a but is masculine. El mapa.'), skills: ['gender:masculine', 'gender:exception'] },
  ],
}
