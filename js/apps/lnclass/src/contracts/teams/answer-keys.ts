import type { FigureModel } from "#contracts/assessment/exercise-sessions.ts"

export type AnswerKeyAnswer = { content: string; matchContent: string | null; correct: boolean }
export type AnswerKeyQuestion = {
  position: number
  content: string
  kind: string | null
  unit: string | null
  /** « 0,5 » ; null sans tolérance. */
  tolerance: string | null
  explanation: string | null
  hint: string | null
  /** Les réponses de chaque case d'une question à plusieurs cases ; un seul groupe sinon. */
  blanks: AnswerKeyAnswer[][]
}
export type AnswerKeyExercise = {
  publicId: string
  title: string
  /** null : un exercice de toute la leçon. */
  essentialName: string | null
  statement: string | null
  statementBlocks: readonly unknown[]
  figure: FigureModel | null
  questions: AnswerKeyQuestion[]
}
export type AnswerKeyModel = {
  courseSlug: string
  courseName: string
  status: string
  questionsCount: number
  exercises: AnswerKeyExercise[]
}
