import { db } from "@lnclass/db"
import type { PendingAssignmentRepositoryPort } from "@lnclass/domain/assessment/ports/pending-assignment-repository-port"

export class PendingAssignmentRepository implements PendingAssignmentRepositoryPort {
  async pendingExercisePublicIds(input: { studentId: number; exercisePublicIds: readonly string[] }): Promise<Set<string>> {
    if (input.exercisePublicIds.length === 0) return new Set()

    const assignments = await db()
      .selectFrom("classroom_assignments")
      .innerJoin("exercises", "exercises.id", "classroom_assignments.assignable_id")
      .select(["classroom_assignments.id", "exercises.public_id"])
      .where("classroom_assignments.classroom_id", "in", (eb) =>
        eb
          .selectFrom("classroom_students")
          .innerJoin("classrooms", "classrooms.id", "classroom_students.classroom_id")
          .select("classroom_students.classroom_id")
          .where("classroom_students.student_id", "=", input.studentId)
          .where("classroom_students.primary", "=", true)
          .where("classroom_students.left_at", "is", null)
          .where("classrooms.status", "=", "active"),
      )
      .where("classroom_assignments.status", "=", "active")
      .where("classroom_assignments.assignable_type", "=", "Exercise")
      .where("exercises.public_id", "in", input.exercisePublicIds)
      .execute()
    if (assignments.length === 0) return new Set()

    const copies = await db()
      .selectFrom("exercise_sessions")
      .select("classroom_assignment_id")
      .where("student_id", "=", input.studentId)
      .where("status", "=", "completed")
      .where(
        "classroom_assignment_id",
        "in",
        assignments.map(({ id }) => id),
      )
      .execute()
    const handedIn = new Set(copies.map((copy) => copy.classroom_assignment_id))
    return new Set(assignments.filter(({ id }) => !handedIn.has(id)).map((assignment) => assignment.public_id))
  }
}
