import type { Result } from "../../shared/result.ts"
import type { Assignable } from "../entities/assignable.ts"
import type { Assignment, AssignmentFields } from "../entities/assignment.ts"

/** Le niveau du contenu lui-même, ou celui de son cours (UDR-0013). */
export interface CourseLevel {
  readonly levelId: number
  readonly seriesId: number | null
}

/** La ressource, son statut et celui de ses parents. */
export class ResolvedAssignable {
  readonly assignable: Assignable
  readonly status: string
  readonly parentsPublished: boolean
  readonly courseLevel: CourseLevel

  constructor(fields: { assignable: Assignable; status: string; parentsPublished: boolean; courseLevel: CourseLevel }) {
    this.assignable = fields.assignable
    this.status = fields.status
    this.parentsPublished = fields.parentsPublished
    this.courseLevel = fields.courseLevel
  }

  get isReadable(): boolean {
    return this.status === "published" && this.parentsPublished
  }
}

/** Une assignation à écrire : la base lui donne son id et son publicId. */
export type NewAssignment = Omit<AssignmentFields, "id" | "publicId">

/** created : dans l'ordre d'entrée ; skipped : écartées car déjà assignées (actives) à la classe. */
export interface BatchCreation {
  readonly created: readonly Assignment[]
  readonly skipped: readonly Assignable[]
}

export interface AssignmentRepositoryPort {
  activeFor(input: { classroomId: number; assignable: Assignable }): Promise<Assignment | null>
  findByPublicId(input: { publicId: string }): Promise<Assignment | null>
  /** Toujours une nouvelle ligne, échéance comprise ; l'index partiel actif refuse un doublon : conflict { base: ["already_assigned"] }. */
  create(input: { assignment: NewAssignment }): Promise<Result<Assignment>>
  /**
   * De 1 à 10 assignations d'une même classe et d'un même envoi (batchPublicId), écrites dans une seule
   * transaction et dans l'ordre reçu. Un exercice déjà assigné est écarté et nommé, les autres partent.
   * Un exercice disparu entre-temps (ADR-0136) : invalid { base: ["unknown_exercise"] }, rien n'est écrit.
   */
  createBatch(input: { assignments: readonly NewAssignment[] }): Promise<Result<BatchCreation>>
  archive(input: { id: number; archivedById: number; at: Date }): Promise<void>
  /** Retrait par la direction (ADR-0071) : archive ses assignations actives dans les classes de cet établissement ; rend leur nombre. */
  archiveAllByTeacherInSchool(input: { teacherId: number; schoolId: number; archivedById: number; at: Date }): Promise<number>
  /** type : « Exercise » (ADR-0072 §4.1) ; key : son public_id. */
  resolveAssignable(input: { type: string; key: string }): Promise<ResolvedAssignable | null>
}
