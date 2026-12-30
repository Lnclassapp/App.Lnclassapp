export type JoinRequestAttributes = {
  readonly id: number
  readonly publicId: string
  readonly teacherId: number
  readonly schoolId: number
  readonly status: string
  readonly teacherName: string
}

/** Demande de rattachement d'un enseignant à un établissement. */
export class JoinRequest implements JoinRequestAttributes {
  /** Défaut à confirmer par le porteur (ADR-0063) : au-delà, une nouvelle demande est refusée (compté sous verrou). */
  static readonly MAX_PENDING_PER_SCHOOL = 5
  /** Voie d'une demande validée à l'inscription, sans décideur, tant que la validation est en pause (ADR-0073). */
  static readonly AUTO = "auto"

  readonly id: number
  readonly publicId: string
  readonly teacherId: number
  readonly schoolId: number
  readonly status: string
  readonly teacherName: string

  constructor(attributes: JoinRequestAttributes) {
    this.id = attributes.id
    this.publicId = attributes.publicId
    this.teacherId = attributes.teacherId
    this.schoolId = attributes.schoolId
    this.status = attributes.status
    this.teacherName = attributes.teacherName
  }

  get isPending(): boolean {
    return this.status === "pending"
  }
}
