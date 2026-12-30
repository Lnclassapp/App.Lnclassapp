export type TeacherDepartureAttributes = {
  readonly id: number
  readonly teacherId: number
  readonly schoolId: number
  readonly detachedById: number
  readonly detachedAt: Date
  readonly reinstatedById: number | null
  readonly reinstatedAt: Date | null
}

/** Retrait d'un enseignant par la direction ; clos à la réintégration. Un seul ouvert par enseignant et établissement (index unique partiel). */
export class TeacherDeparture implements TeacherDepartureAttributes {
  readonly id: number
  readonly teacherId: number
  readonly schoolId: number
  readonly detachedById: number
  readonly detachedAt: Date
  readonly reinstatedById: number | null
  readonly reinstatedAt: Date | null

  constructor(attributes: TeacherDepartureAttributes) {
    this.id = attributes.id
    this.teacherId = attributes.teacherId
    this.schoolId = attributes.schoolId
    this.detachedById = attributes.detachedById
    this.detachedAt = attributes.detachedAt
    this.reinstatedById = attributes.reinstatedById
    this.reinstatedAt = attributes.reinstatedAt
  }

  get isOpen(): boolean {
    return this.reinstatedAt === null
  }
}
