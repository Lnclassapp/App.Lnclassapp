export type MembershipFields = {
  readonly classroomId: number
  readonly studentId: number
  readonly primary: boolean
  readonly joinedAt: Date
  readonly leftAt: Date | null
  readonly classroomStatus: string
  /** joinedVia, removedAt : null pour qui ne les lit pas (ADR-0085 §4.4, §4.5). */
  readonly joinedVia?: string | null
  readonly removedAt?: Date | null
}

/** Adhésion d'un élève à une classe, avec le statut de la classe (ADR-0040, 0041, 0085). */
export class Membership {
  readonly classroomId: number
  readonly studentId: number
  readonly primary: boolean
  readonly joinedAt: Date
  readonly leftAt: Date | null
  readonly classroomStatus: string
  readonly joinedVia: string | null
  readonly removedAt: Date | null

  constructor(fields: MembershipFields) {
    this.classroomId = fields.classroomId
    this.studentId = fields.studentId
    this.primary = fields.primary
    this.joinedAt = fields.joinedAt
    this.leftAt = fields.leftAt
    this.classroomStatus = fields.classroomStatus
    this.joinedVia = fields.joinedVia ?? null
    this.removedAt = fields.removedAt ?? null
  }

  get isActive(): boolean {
    return this.leftAt === null
  }

  get isClassroomActive(): boolean {
    return this.classroomStatus === "active"
  }

  get isRemoved(): boolean {
    return this.removedAt !== null
  }
}
