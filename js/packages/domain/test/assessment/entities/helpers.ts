import { Answer } from "../../../src/assessment/entities/answer.ts"
import { ExerciseSession, type ExerciseSessionFields } from "../../../src/assessment/entities/exercise-session.ts"
import { Question, type QuestionFields } from "../../../src/assessment/entities/question.ts"

/** Une question du type donné ; ses propositions n'ont que ce que le cas précise. */
export const questionOf = (questionType: string, answers: readonly Answer[], fields: Partial<QuestionFields> = {}): Question =>
  new Question({ id: 9, position: 1, content: "?", explanation: null, questionType, answers, ...fields })

/** Une proposition par drapeau, d'id 1 à n. */
export const flagged = (...flags: boolean[]): Answer[] =>
  flags.map((correct, index) => new Answer({ id: index + 1, position: index + 1, content: `p${index}`, correct }))

/** Les réponses acceptées de chaque case, d'id 1 à n. */
export const inBlanks = (...cases: (readonly string[])[]): Answer[] =>
  cases
    .flatMap((accepted, blank) => accepted.map((content) => ({ content, blank })))
    .map((answer, index) => new Answer({ id: index + 1, position: index + 1, correct: true, ...answer }))

export const sessionOf = (fields: Partial<ExerciseSessionFields> = {}): ExerciseSession =>
  new ExerciseSession({
    id: 1,
    publicId: "s",
    studentId: 2,
    exerciseId: 3,
    status: "started",
    questionCount: 4,
    answeredCount: 3,
    correctCount: 2,
    progressPercent: 75,
    scorePercent: null,
    kind: "standard",
    knowledgeGapId: null,
    classroomAssignmentId: null,
    startedAt: new Date(),
    completedAt: null,
    ...fields,
  })
