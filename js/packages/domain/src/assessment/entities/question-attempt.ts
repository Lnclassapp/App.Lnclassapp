export type QuestionAttemptFields = {
  readonly sessionId: number
  readonly questionId: number
  readonly selectedAnswerIds: readonly number[]
  readonly correct: boolean
  readonly answeredAt: Date
  readonly responseText?: string | null
  readonly blankResponses?: readonly string[]
  readonly blankResults?: readonly boolean[]
  readonly unanswered?: boolean
}

export class QuestionAttempt {
  readonly sessionId: number
  readonly questionId: number
  readonly selectedAnswerIds: readonly number[]
  readonly correct: boolean
  readonly answeredAt: Date
  readonly responseText: string | null
  /** La réponse et le verdict de chaque case ; vides pour une question à une case. */
  readonly blankResponses: readonly string[]
  readonly blankResults: readonly boolean[]
  /** La question est restée vide à la copie (ne compte pas comme une réponse donnée). */
  readonly unanswered: boolean

  constructor(fields: QuestionAttemptFields) {
    this.sessionId = fields.sessionId
    this.questionId = fields.questionId
    this.selectedAnswerIds = fields.selectedAnswerIds
    this.correct = fields.correct
    this.answeredAt = fields.answeredAt
    this.responseText = fields.responseText ?? null
    this.blankResponses = fields.blankResponses ?? []
    this.blankResults = fields.blankResults ?? []
    this.unanswered = fields.unanswered ?? false
  }
}
