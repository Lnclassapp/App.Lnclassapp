import { Grading } from "./grading.ts"

export type AppreciationLevel = "very_good" | "good" | "fair" | "needs_work"
/** [numéro de la question, corrigée automatiquement, juste] */
export type QuestionOutcome = readonly [number: number, autoGraded: boolean, correct: boolean | null]

type AppreciationFields = Pick<Appreciation, "level" | "grade" | "weakNumbers" | "scope" | "essentialName">

export class Appreciation {
  /** Seuils sur la note sur 20 affichée : 79 %, affiché 16/20, est « Très bien ». */
  static readonly LEVELS = { very_good: 16, good: 12, fair: 10 } as const

  readonly level: AppreciationLevel
  /** La note sur 20 affichée. */
  readonly grade: number
  /** Les numéros des questions en cause, croissants. */
  readonly weakNumbers: readonly number[]
  /** essential : exercice de notion, essentialName la nomme ; lesson : exercice de toute la leçon, aucune notion nommée. */
  readonly scope: "essential" | "lesson"
  readonly essentialName: string | null

  constructor(fields: AppreciationFields) {
    this.level = fields.level
    this.grade = fields.grade
    this.weakNumbers = fields.weakNumbers
    this.scope = fields.scope
    this.essentialName = fields.essentialName
  }

  /**
   * outcomes : toutes les questions de l'exercice. Une question est en cause si elle est corrigée automatiquement et fausse ou
   * sans réponse.
   */
  static for(input: { scorePercent: number; outcomes: readonly QuestionOutcome[]; essentialName?: string | null }): Appreciation {
    const { very_good, good, fair } = Appreciation.LEVELS
    const essentialName = input.essentialName ?? null
    const grade = Grading.gradeOn20(input.scorePercent)
    const level = grade >= very_good ? "very_good" : grade >= good ? "good" : grade >= fair ? "fair" : "needs_work"
    const weakNumbers = input.outcomes.flatMap(([number, autoGraded, correct]) => (autoGraded && !correct ? [number] : []))
    weakNumbers.sort((a, b) => a - b)
    return new Appreciation({ level, grade, weakNumbers, scope: essentialName === null ? "lesson" : "essential", essentialName })
  }

  /** review? : il y a quelque chose à revoir. */
  get isReview(): boolean {
    return this.weakNumbers.length > 0
  }
}
