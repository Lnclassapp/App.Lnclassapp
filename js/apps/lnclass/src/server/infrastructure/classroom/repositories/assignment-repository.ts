import { type ClassroomAssignmentsTable, db, isUniqueViolation, transaction } from "@lnclass/db"
import { Assignable } from "@lnclass/domain/classroom/entities/assignable"
import { Assignment } from "@lnclass/domain/classroom/entities/assignment"
import {
  type AssignmentRepositoryPort,
  type BatchCreation,
  type NewAssignment,
  ResolvedAssignable,
} from "@lnclass/domain/classroom/ports/assignment-repository-port"
import { newPublicId } from "@lnclass/domain/shared/public-id"
import { failure, type Result, success } from "@lnclass/domain/shared/result"
import type { Selectable } from "kysely"
import { requestHqPass } from "#server/infrastructure/analytics/gateways/hq-pass.ts"

type AssignmentRow = Selectable<ClassroomAssignmentsTable>

const ONE_ACTIVE_INDEX = "index_classroom_assignments_one_active"

/** Annule l'envoi, sans remonter à l'appelant (ActiveRecord::Rollback). */
class Rollback extends Error {}

const toEntity = (row: AssignmentRow, assignable: Assignable): Assignment =>
  new Assignment({
    id: row.id,
    publicId: row.public_id,
    classroomId: row.classroom_id,
    assignable,
    status: row.status as Assignment["status"],
    assignedById: row.assigned_by_id,
    assignedAt: row.assigned_at,
    archivedAt: row.archived_at,
    dueOn: row.due_on,
    batchPublicId: row.batch_public_id,
  })

/** Assignations d'une classe et leur échéance ; seul l'exercice s'assigne (ADR-0072 §4.1). */
export class AssignmentRepository implements AssignmentRepositoryPort {
  async activeFor({ classroomId, assignable }: { classroomId: number; assignable: Assignable }): Promise<Assignment | null> {
    const row = await db()
      .selectFrom("classroom_assignments")
      .selectAll()
      .where("classroom_id", "=", classroomId)
      .where("assignable_type", "=", assignable.type)
      .where("assignable_id", "=", assignable.id)
      .where("status", "=", "active")
      .limit(1)
      .executeTakeFirst()
    return row ? toEntity(row, assignable) : null
  }

  async findByPublicId({ publicId }: { publicId: string }): Promise<Assignment | null> {
    const row = await db().selectFrom("classroom_assignments").selectAll().where("public_id", "=", publicId).executeTakeFirst()
    if (!row) return null
    const exercise = await db()
      .selectFrom("exercises")
      .select(["public_id", "title"])
      .where("id", "=", row.assignable_id)
      .executeTakeFirstOrThrow()
    return toEntity(row, new Assignable({ type: "Exercise", id: row.assignable_id, key: exercise.public_id, name: exercise.title }))
  }

  async create({ assignment }: { assignment: NewAssignment }): Promise<Result<Assignment>> {
    const { assignable, assignedById } = assignment
    if (assignedById === null) throw new Error("une assignation à créer a un auteur")
    const now = new Date()
    try {
      // Point de sauvegarde : un index unique qui refuse ne casse pas la transaction du use case. Le lien polymorphe n'a pas de
      // clé étrangère : l'exercice est verrouillé comme le ferait la base (FOR KEY SHARE), pour qu'une suppression de sa leçon
      // en cours attende ou soit attendue, jamais un devoir vers un exercice disparu (ADR-0136).
      const row = await transaction(
        async () => {
          const exercise = await db().selectFrom("exercises").select("id").where("id", "=", assignable.id).forKeyShare().executeTakeFirst()
          if (!exercise) return null
          return db()
            .insertInto("classroom_assignments")
            .values({
              public_id: newPublicId(),
              classroom_id: assignment.classroomId,
              assignable_type: assignable.type,
              assignable_id: assignable.id,
              status: "active",
              assigned_by_id: assignedById,
              assigned_at: assignment.assignedAt,
              due_on: assignment.dueOn ?? null,
              batch_public_id: assignment.batchPublicId ?? null,
              created_at: now,
              updated_at: now,
            })
            .returningAll()
            .executeTakeFirstOrThrow()
        },
        { requiresNew: true },
      )
      if (!row) return failure("not_found")
      requestHqPass("events")
      return success(toEntity(row, assignable))
    } catch (error) {
      // Seul l'index « une assignation active » dit « déjà assigné » ; une collision de public_id monte, bruyante (B-022).
      if (isUniqueViolation(error) && error.constraint === ONE_ACTIVE_INDEX) return failure("conflict", { base: ["already_assigned"] })
      throw error
    }
  }

  /** Une transaction ; chaque create a son point de sauvegarde, un doublon écarte l'exercice sans abîmer les autres. */
  async createBatch({ assignments }: { assignments: readonly NewAssignment[] }): Promise<Result<BatchCreation>> {
    const results = new Map<number, Result<Assignment>>()
    // Deux envois simultanés des mêmes exercices dans l'ordre inverse se bloqueraient : on écrit toujours par assignable.id
    // croissant ; created et skipped, eux, gardent l'ordre demandé.
    const ordered = [...assignments.entries()].sort(([, a], [, b]) => a.assignable.id - b.assignable.id)
    try {
      await transaction(async () => {
        for (const [index, assignment] of ordered) {
          const result = await this.create({ assignment })
          // Un exercice disparu n'est pas « déjà assigné » : tout l'envoi est annulé et refusé comme un exercice inconnu.
          if (!result.ok && result.code === "not_found") throw new Rollback()
          results.set(index, result)
        }
      })
    } catch (error) {
      if (error instanceof Rollback) return failure("invalid", { base: ["unknown_exercise"] })
      throw error
    }

    const created: Assignment[] = []
    const skipped: Assignable[] = []
    for (const [index, assignment] of assignments.entries()) {
      const result = results.get(index)
      if (result?.ok) created.push(result.value)
      else skipped.push(assignment.assignable)
    }
    return success({ created, skipped })
  }

  async archive({ id, archivedById, at }: { id: number; archivedById: number; at: Date }): Promise<void> {
    await this.#archiveActive(archivedById, at).where("id", "=", id).execute()
  }

  /** Un seul UPDATE (ADR-0071 §6) : statut, archived_at et archived_by_id ensemble, la contrainte de la table tient. */
  async archiveAllByTeacherInSchool(input: { teacherId: number; schoolId: number; archivedById: number; at: Date }): Promise<number> {
    const { numUpdatedRows } = await this.#archiveActive(input.archivedById, input.at)
      .where("assigned_by_id", "=", input.teacherId)
      .where("classroom_id", "in", db().selectFrom("classrooms").select("id").where("school_id", "=", input.schoolId))
      .executeTakeFirst()
    return Number(numUpdatedRows)
  }

  /** Un autre type que l'exercice ne se résout pas. */
  async resolveAssignable({ type, key }: { type: string; key: string }): Promise<ResolvedAssignable | null> {
    if (type !== "Exercise") return null
    // Un exercice de toute la leçon n'a pas de notion : la leçon se lit par exercises.course_id (ADR-0113).
    const row = await db()
      .selectFrom("exercises")
      .innerJoin("courses", "courses.id", "exercises.course_id")
      .leftJoin("essentials", "essentials.id", "exercises.essential_id")
      .select(["exercises.id", "exercises.public_id", "exercises.title", "exercises.status"])
      .select(["courses.level_id", "courses.series_id", "courses.status as course_status", "essentials.status as essential_status"])
      .where("exercises.public_id", "=", key)
      .executeTakeFirst()
    if (!row) return null
    return new ResolvedAssignable({
      assignable: new Assignable({ type, id: row.id, key: row.public_id, name: row.title }),
      status: row.status,
      parentsPublished: row.course_status === "published" && (row.essential_status ?? "published") === "published",
      courseLevel: { levelId: row.level_id, seriesId: row.series_id },
    })
  }

  #archiveActive(archivedById: number, at: Date) {
    return db()
      .updateTable("classroom_assignments")
      .set({ status: "archived", archived_by_id: archivedById, archived_at: at, updated_at: at })
      .where("status", "=", "active")
  }
}
