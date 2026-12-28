/** L'exercice de la fenêtre « Ton premier exercice ». sessionPublicId : la copie à reprendre, à la question resumeNumber. */
export type FirstExercise = {
  kind: "resume" | "start"
  exercisePublicId: string
  title: string
  /** null pour un exercice donné par la classe. */
  lessonName: string | null
  materialName: string
  sessionPublicId: string | null
  resumeNumber: number | null
  /** Donné par la classe : la fenêtre le dit à la place de la leçon. */
  assigned: boolean
}
/** GET /students/first-exercise ; exercise null : rien à proposer, aucune fenêtre. */
export type FirstExerciseModel = { exercise: FirstExercise | null }
