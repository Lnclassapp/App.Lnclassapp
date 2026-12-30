const STATUSES = ["pending", "remediated", "self_corrected"] as const
export type KnowledgeGapStatus = (typeof STATUSES)[number]

type KnowledgeGapFields = Pick<KnowledgeGap, "id" | "studentId" | "essentialId" | "status" | "failedSessionsCount">

export class KnowledgeGap {
  static readonly STATUSES = STATUSES

  readonly id: number
  readonly studentId: number
  readonly essentialId: number
  readonly status: KnowledgeGapStatus
  readonly failedSessionsCount: number

  constructor(fields: KnowledgeGapFields) {
    this.id = fields.id
    this.studentId = fields.studentId
    this.essentialId = fields.essentialId
    this.status = fields.status
    this.failedSessionsCount = fields.failedSessionsCount
  }

  get isPending(): boolean {
    return this.status === "pending"
  }
}
