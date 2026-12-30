const STATUSES = ["started", "completed", "abandoned"] as const
const KINDS = ["standard", "remediation"] as const
export type SessionStatus = (typeof STATUSES)[number]
export type SessionKind = (typeof KINDS)[number]

export type ExerciseSessionFields = {
  readonly id: number
  readonly publicId: string
  readonly studentId: number
  readonly exerciseId: number
  readonly status: SessionStatus
  readonly questionCount: number
  readonly answeredCount: number
  readonly correctCount: number
  readonly progressPercent: number
  readonly scorePercent: number | null
  readonly kind: SessionKind
  readonly knowledgeGapId: number | null
  readonly classroomAssignmentId: number | null
  readonly startedAt: Date
  readonly completedAt: Date | null
  /** Les questions dont l'élève a ouvert l'indice dans cette copie. */
  readonly hintedQuestionIds?: readonly number[]
}

/** Une session à enregistrer : la base lui donne son id et son public_id. */
export type NewExerciseSession = Omit<ExerciseSessionFields, "id" | "publicId">

export class ExerciseSession {
  static readonly STATUSES = STATUSES
  static readonly KINDS = KINDS

  readonly id: number
  readonly publicId: string
  readonly studentId: number
  readonly exerciseId: number
  readonly status: SessionStatus
  readonly questionCount: number
  readonly answeredCount: number
  readonly correctCount: number
  readonly progressPercent: number
  readonly scorePercent: number | null
  readonly kind: SessionKind
  readonly knowledgeGapId: number | null
  readonly classroomAssignmentId: number | null
  readonly startedAt: Date
  readonly completedAt: Date | null
  readonly hintedQuestionIds: readonly number[]

  constructor(fields: ExerciseSessionFields) {
    this.id = fields.id
    this.publicId = fields.publicId
    this.studentId = fields.studentId
    this.exerciseId = fields.exerciseId
    this.status = fields.status
    this.questionCount = fields.questionCount
    this.answeredCount = fields.answeredCount
    this.correctCount = fields.correctCount
    this.progressPercent = fields.progressPercent
    this.scorePercent = fields.scorePercent
    this.kind = fields.kind
    this.knowledgeGapId = fields.knowledgeGapId
    this.classroomAssignmentId = fields.classroomAssignmentId
    this.startedAt = fields.startedAt
    this.completedAt = fields.completedAt
    this.hintedQuestionIds = fields.hintedQuestionIds ?? []
  }

  get isStarted(): boolean {
    return this.status === "started"
  }

  get isCompleted(): boolean {
    return this.status === "completed"
  }

  get isRemediation(): boolean {
    return this.kind === "remediation"
  }

  /** Toutes les questions ont une réponse. */
  get isComplete(): boolean {
    return this.answeredCount === this.questionCount
  }

  with(changes: Partial<ExerciseSessionFields>): ExerciseSession {
    return new ExerciseSession({ ...this, ...changes })
  }
}
