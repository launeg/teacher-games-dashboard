# Product Specification

## Problem

Teachers often know what they want students to learn and may have an idea for an activity, but turning that idea into a polished interactive experience takes time and technical skill. Existing tools can be rigid templates or require teachers to construct every question and interaction manually.

Teacher Games Dashboard provides a fast path from learning goal to an editable activity, without requiring a teacher to code.

## Primary user

A teacher creating a short classroom activity or assigned practice activity. They may arrive with only a goal, a rough game idea, or materials they already use.

## Core flow

1. The teacher chooses a start mode: guided planning, existing idea, or existing materials.
2. The teacher creates or confirms a lesson goal and audience.
3. The system creates an editable activity draft using a supported game template.
4. The teacher edits concepts, questions, answers, hints, and round order.
5. The teacher previews the activity as a student.
6. The teacher assigns it to a class. Students complete the activity and the teacher reviews results.

## Product model

The application distinguishes five layers:

| Layer | Purpose |
| --- | --- |
| Lesson goal | Subject, audience, learning objective, duration |
| Materials | Vocabulary, rules, facts, source text, examples |
| Questions | Prompts, choices, answers, hints, explanations |
| Activity | A template plus ordered rounds and settings |
| Delivery | Assignment or live session, student attempts, results |

## V1 scope

- Teacher and student accounts with role-based access
- Class creation, enrollment, and assignment creation
- One activity type: multiple-choice quiz rounds
- Manual authoring and editing of activities
- Student activity runner and attempt submission
- Teacher view of completion and score data
- A preview mode using the same runner as the student experience

## Out of scope for V1

- Arbitrary generated HTML, JavaScript, or user-supplied executable code
- A per-game sandbox, virtual machine, or custom code hosting
- Drag-and-drop canvas game construction
- Live multiplayer and real-time scoreboards
- External content-generation integration
- Uploading documents or images

## Later milestones

- Template chooser: matching, flashcards, ordering, and short answer
- A provider-neutral planning/content connector that produces validated activity data
- Drag-and-drop reordering of rounds and questions
- Live host sessions, join codes, and real-time scoreboard updates
- Synthetic student personas for demo data and product testing

## Success criteria

- A teacher can create, preview, and assign a useful activity without writing code.
- A student can complete an assignment on a browser and receive feedback.
- A teacher can see which students completed an activity and which questions were difficult.
- Every generated or edited activity stays within a safe, validated game-definition format.
