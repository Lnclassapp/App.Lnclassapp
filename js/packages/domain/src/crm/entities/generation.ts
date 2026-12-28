const KINDS = ["briefing", "dictation", "whatsapp_draft", "pedagogy_report"] as const
const STATUSES = ["pending", "done", "failed"] as const
const ERROR_CODES = ["not_configured", "timeout", "provider_error", "invalid_response"] as const
export type GenerationKind = (typeof KINDS)[number]
export type GenerationStatus = (typeof STATUSES)[number]
export type GenerationErrorCode = (typeof ERROR_CODES)[number]

export type GenerationFields = {
  publicId: string | null
  schoolId: number
  kind: GenerationKind
  status: GenerationStatus
  requestedById: number
  followUpId: number | null
  inputFingerprint: string | null
  content: string | null
  errorCode: GenerationErrorCode | null
  model: string | null
  inputTokens: number | null
  outputTokens: number | null
  durationMs: number | null
  /** Facultatif : une génération pas encore écrite n'a pas d'instant. */
  createdAt?: Date | null
}

/** Une génération d'un modèle de langage (briefing, dictée, brouillon, rapport). */
export class Generation {
  static readonly KINDS = KINDS
  static readonly STATUSES = STATUSES
  static readonly ERROR_CODES = ERROR_CODES

  readonly publicId: string | null
  readonly schoolId: number
  readonly kind: GenerationKind
  readonly status: GenerationStatus
  readonly requestedById: number
  readonly followUpId: number | null
  readonly inputFingerprint: string | null
  readonly content: string | null
  readonly errorCode: GenerationErrorCode | null
  readonly model: string | null
  readonly inputTokens: number | null
  readonly outputTokens: number | null
  readonly durationMs: number | null
  readonly createdAt: Date | null

  constructor(fields: GenerationFields) {
    this.publicId = fields.publicId
    this.schoolId = fields.schoolId
    this.kind = fields.kind
    this.status = fields.status
    this.requestedById = fields.requestedById
    this.followUpId = fields.followUpId
    this.inputFingerprint = fields.inputFingerprint
    this.content = fields.content
    this.errorCode = fields.errorCode
    this.model = fields.model
    this.inputTokens = fields.inputTokens
    this.outputTokens = fields.outputTokens
    this.durationMs = fields.durationMs
    this.createdAt = fields.createdAt ?? null
  }

  with(changes: Partial<GenerationFields>): Generation {
    return new Generation({ ...this, ...changes })
  }

  get isPending(): boolean {
    return this.status === "pending"
  }

  get isDone(): boolean {
    return this.status === "done"
  }

  get isFailed(): boolean {
    return this.status === "failed"
  }
}
