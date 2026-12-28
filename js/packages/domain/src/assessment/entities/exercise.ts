import { CONTENT_STATUSES, type ContentStatus } from "../../shared/content-status.ts"
import { Errors } from "../../shared/errors.ts"
import type { Question } from "./question.ts"
import { isBlank, lengthOf, squish, strip } from "./text.ts"

const TYPES = ["fixation", "evaluation"] as const
export type ExerciseType = (typeof TYPES)[number]

const presentText = (value: string | null): string | null => {
  const text = strip(value ?? "")
  return isBlank(text) ? null : text
}

export type ExerciseFields = {
  id: number
  publicId: string
  courseId: number | null
  title: string | null
  exerciseType: ExerciseType
  status: ContentStatus
  position?: number | null
  /** null : exercice de toute la leçon. */
  essentialId?: number | null
  authorId?: number | null
  publishedAt?: Date | null
  archivedAt?: Date | null
  parentsPublished?: boolean | null
  statement?: string | null
  /** Le sujet en blocs (document, tableau) : non validé ici, l'import le fait (StatementBlocks). */
  statementBlocks?: readonly Readonly<Record<string, unknown>>[] | null
  /** Le sujet de devoir de l'exercice ; null pour un exercice de notion ou de toute la leçon (ADR-0121). */
  subjectId?: number | null
  /** Une phrase montrée avant la vérification. */
  hint?: string | null
  questions?: readonly Question[] | null
}

export class Exercise {
  static readonly modelKey = "entities/assessment/exercise"
  static readonly TYPES: readonly ExerciseType[] = TYPES
  static readonly TITLE_MAX = 150
  /** Le sujet est envoyé à chaque élève qui ouvre l'exercice : borné comme le schéma de l'import. */
  static readonly STATEMENT_MAX = 5000
  static readonly HINT_MAX = 400

  readonly id: number
  readonly publicId: string
  readonly courseId: number | null
  readonly essentialId: number | null
  readonly exerciseType: ExerciseType
  readonly position: number | null
  readonly authorId: number | null
  readonly status: ContentStatus
  readonly publishedAt: Date | null
  readonly archivedAt: Date | null
  readonly parentsPublished: boolean | null
  readonly statementBlocks: readonly Readonly<Record<string, unknown>>[] | null
  readonly subjectId: number | null
  readonly title: string | null
  readonly statement: string | null
  readonly hint: string | null
  readonly questions: readonly Question[]
  /** Remplies par isValid. */
  errors = new Errors()

  constructor(fields: ExerciseFields) {
    this.id = fields.id
    this.publicId = fields.publicId
    this.courseId = fields.courseId
    this.essentialId = fields.essentialId ?? null
    this.exerciseType = fields.exerciseType
    this.position = fields.position ?? null
    this.authorId = fields.authorId ?? null
    this.status = fields.status
    this.publishedAt = fields.publishedAt ?? null
    this.archivedAt = fields.archivedAt ?? null
    this.parentsPublished = fields.parentsPublished ?? null
    this.statementBlocks = fields.statementBlocks ?? null
    this.subjectId = fields.subjectId ?? null
    this.title = fields.title === null ? null : squish(fields.title)
    this.statement = presentText(fields.statement ?? null)
    this.hint = presentText(fields.hint ?? null)
    this.questions = fields.questions ?? []
  }

  get isValid(): boolean {
    this.errors = new Errors()
    if (isBlank(this.title)) this.errors.add("title", "blank")
    this.#limit("title", Exercise.TITLE_MAX)
    this.#limit("statement", Exercise.STATEMENT_MAX)
    this.#limit("hint", Exercise.HINT_MAX)
    if (this.courseId === null) this.errors.add("course_id", "blank")
    if (!TYPES.includes(this.exerciseType)) this.errors.add("exercise_type", "inclusion")
    if (!CONTENT_STATUSES.includes(this.status)) this.errors.add("status", "inclusion")
    return this.errors.empty
  }

  #limit(attribute: "title" | "statement" | "hint", count: number): void {
    if (lengthOf(this[attribute] ?? "") > count) this.errors.add(attribute, { code: "too_long", count })
  }

  get isLessonWide(): boolean {
    return this.essentialId === null
  }

  get isPublished(): boolean {
    return this.status === "published"
  }

  get isReadableChainPublished(): boolean {
    return this.isPublished && this.parentsPublished === true
  }

  /**
   * Au moins une question, toutes bien construites (ADR-0035), dont une corrigée automatiquement (ADR-0115) : sans elle, la
   * copie n'a pas de note.
   */
  get isPublishable(): boolean {
    return (
      this.questions.every(({ structureErrors }) => structureErrors.length === 0) &&
      this.questions.some((question) => question.isAutoGraded)
    )
  }

  /** Les questions dont l'image manque ou n'a pas de texte de remplacement, par numéro : { 2: ["image_missing"] }. */
  get imageErrors(): Readonly<Record<number, readonly string[]>> {
    return Object.fromEntries(
      this.questions.map(({ imageErrors }, index) => [index + 1, imageErrors] as const).filter(([, errors]) => errors.length > 0),
    )
  }

  /** questions_locked? : une question tentée ne se modifie plus (ADR-0036, ADR-0054). */
  isQuestionsLocked({ hasAttempts }: { hasAttempts: boolean }): boolean {
    return hasAttempts
  }
}
