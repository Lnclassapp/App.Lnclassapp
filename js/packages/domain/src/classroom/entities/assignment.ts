import type { CalendarDate } from "../../shared/calendar-date.ts"
import type { Assignable } from "./assignable.ts"

const STATUSES = ["active", "archived"] as const
export type AssignmentStatus = (typeof STATUSES)[number]

export type AssignmentFields = {
  readonly id: number
  readonly publicId: string
  readonly classroomId: number
  readonly assignable: Assignable
  readonly status: AssignmentStatus
  readonly assignedById: number | null
  readonly assignedAt: Date
  readonly archivedAt: Date | null
  /** Le prochain jour de séance de l'auteur, figé à l'assignation (ADR-0072 §4.3) ; null sans jours. */
  readonly dueOn?: CalendarDate | null
  /** L'envoi (plusieurs exercices en un devoir) qui a créé l'assignation ; null pour un exercice assigné seul. */
  readonly batchPublicId?: string | null
}

/** Assignation d'une ressource à une classe ; une réassignation crée une nouvelle ligne (ADR-0048). */
export class Assignment {
  static readonly STATUSES = STATUSES

  readonly id: number
  readonly publicId: string
  readonly classroomId: number
  readonly assignable: Assignable
  readonly status: AssignmentStatus
  readonly assignedById: number | null
  readonly assignedAt: Date
  readonly archivedAt: Date | null
  readonly dueOn: CalendarDate | null
  readonly batchPublicId: string | null

  constructor(fields: AssignmentFields) {
    this.id = fields.id
    this.publicId = fields.publicId
    this.classroomId = fields.classroomId
    this.assignable = fields.assignable
    this.status = fields.status
    this.assignedById = fields.assignedById
    this.assignedAt = fields.assignedAt
    this.archivedAt = fields.archivedAt
    this.dueOn = fields.dueOn ?? null
    this.batchPublicId = fields.batchPublicId ?? null
  }

  get isActive(): boolean {
    return this.status === "active"
  }
}
