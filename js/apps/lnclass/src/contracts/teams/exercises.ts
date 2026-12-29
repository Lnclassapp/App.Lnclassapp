/** key : un nom opaque ; l'identifiant en base ne sort jamais. */
export type AnswerTextModel = { key: string; content: string; matchContent: string | null; correct: boolean; blank: number }
export type QuestionTextModel = {
  key: string
  type: string
  content: string
  explanation: string
  hint: string
  answers: AnswerTextModel[]
}
export type ExerciseTextModel = {
  publicId: string
  status: string
  title: string
  statement: string
  hint: string
  questions: QuestionTextModel[]
}
/** Un refus rend aussi l'exercice tel qu'il est en base : ses questions ont pu changer depuis l'ouverture. */
export type ExerciseTextRefusal = { exercise: ExerciseTextModel }
