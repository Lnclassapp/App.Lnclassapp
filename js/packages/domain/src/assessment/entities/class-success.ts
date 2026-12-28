import { Grading } from "./grading.ts"

type ClassSuccessFields = Pick<ClassSuccess, "exerciseId" | "presentCount" | "doneCount" | "passedCount">

/** La réussite d'une classe sur un exercice. */
export class ClassSuccess {
  /** Le public_id de l'exercice (ancre de la ligne). */
  readonly exerciseId: string
  readonly presentCount: number
  readonly doneCount: number
  readonly passedCount: number

  constructor(fields: ClassSuccessFields) {
    this.exerciseId = fields.exerciseId
    this.presentCount = fields.presentCount
    this.doneCount = fields.doneCount
    this.passedCount = fields.passedCount
  }

  /**
   * scoresByStudent : les notes des copies terminées de chaque élève ; un élève compte une fois, sur sa meilleure copie.
   * Réussi = la note affichée atteint celle du seuil de réussite (ADR-0106).
   */
  static build(input: { exerciseId: string; presentCount: number; scoresByStudent: ReadonlyMap<number, readonly number[]> }): ClassSuccess {
    const bests = [...input.scoresByStudent.values()].filter((scores) => scores.length > 0).map((scores) => Math.max(...scores))
    return new ClassSuccess({
      exerciseId: input.exerciseId,
      presentCount: input.presentCount,
      doneCount: bests.length,
      passedCount: bests.filter((best) => Grading.reaches(best, Grading.PASS_THRESHOLD)).length,
    })
  }

  get isDone(): boolean {
    return this.doneCount > 0
  }
}
