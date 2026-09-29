# Data Model

## Relational entities

| Entity | Important fields | Purpose |
| --- | --- | --- |
`teacher_accounts` | `id`, `email`, `display_name` | Teacher identities |
| `classes` | `id`, `teacher_id`, `name` | Teacher-owned classes |
| `participants` | `id`, `class_id`, `alias` | Pseudonymous student identity |
| `learning_games` | `id`, `author_id`, `title`, `status` | Stable authored game identity |
| `game_versions` | `id`, `game_id`, `version`, `definition JSONB` | Immutable, validated game revisions |
| `assignments` | `id`, `class_id`, `game_version_id`, `due_at` | A published game for a class |
| `attempts` | `id`, `assignment_id`, `participant_id`, `score`, `submitted_at` | A participant's completed run |
| `attempt_answers` | `attempt_id`, `question_id`, `answer`, `is_correct` | Per-question reporting data |
| `learning_targets` | `id`, `game_version_id`, `label`, `weight` | Target coverage and reporting |

## Why PostgreSQL and JSONB

Classes, enrollment, assignments, and results are relational and need reliable joins and authorization checks. Activity content is flexible: a matching game and a multiple-choice game will not have identical round shapes. PostgreSQL JSONB provides that flexibility without introducing a second database.

## V1 game-definition shape

```json
{
  "type": "multiple_choice",
  "title": "Spanish present tense",
  "learningGoal": "Distinguish yo and tu present-tense endings",
  "questions": [
    {
      "id": "q1",
      "prompt": "Choose the correct form of comer for yo.",
      "choices": ["como", "comes", "comemos"],
      "correctChoice": "como",
      "explanation": "Yo uses the -o ending."
    }
  ]
}
```

The backend validates this shape before creating an activity version. The client never treats activity content as executable HTML or JavaScript.

## Versioning rule

An assignment points to a specific `activity_version`. Editing an activity after it has been assigned creates a new draft version; it does not change what prior students saw or invalidate existing results.
