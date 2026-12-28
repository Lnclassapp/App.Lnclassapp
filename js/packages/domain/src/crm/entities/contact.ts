const POSITIONS = ["director", "censor", "educator", "teacher", "founder", "other"] as const
export type ContactPosition = (typeof POSITIONS)[number]

export type ContactFields = {
  publicId: string | null
  schoolId: number
  fullName: string
  position: ContactPosition
  phone: string | null
  note: string | null
  createdById: number
  archivedAt: Date | null
}

/** Personne à appeler dans une école ; se retire par archivage, jamais par suppression. */
export class Contact {
  static readonly POSITIONS = POSITIONS
  static readonly PHONE_FORMAT = /^0[157][0-9]{8}$/
  static readonly NAME_MAX = 80
  static readonly NOTE_MAX = 500

  readonly publicId: string | null
  readonly schoolId: number
  readonly fullName: string
  readonly position: ContactPosition
  readonly phone: string | null
  readonly note: string | null
  readonly createdById: number
  readonly archivedAt: Date | null

  constructor(fields: ContactFields) {
    this.publicId = fields.publicId
    this.schoolId = fields.schoolId
    this.fullName = fields.fullName
    this.position = fields.position
    this.phone = fields.phone
    this.note = fields.note
    this.createdById = fields.createdById
    this.archivedAt = fields.archivedAt
  }

  get isArchived(): boolean {
    return this.archivedAt !== null
  }
}
