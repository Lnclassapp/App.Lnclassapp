import { db } from "@lnclass/db"
import { isBlank } from "@lnclass/domain/shared/natural-key"

/** Rien d'autre : ni identifiant, ni code d'établissement, ni jeton de lien, ni effectif. */
export type StudentSchoolQueryRow = { name: string; sigle: string | null; drenaName: string; schoolType: string }

/** L'établissement de l'élève connecté. */
export class StudentSchoolQuery {
  /** null : aucune classe principale active, l'élève n'a pas d'établissement à montrer. */
  async call({ studentId }: { studentId: number | null }): Promise<StudentSchoolQueryRow | null> {
    if (studentId === null) return null
    const row = await db()
      .selectFrom("classroom_students")
      .innerJoin("classrooms", "classrooms.id", "classroom_students.classroom_id")
      .innerJoin("schools", "schools.id", "classrooms.school_id")
      .innerJoin("drenas", "drenas.id", "schools.drena_id")
      .where("classroom_students.student_id", "=", studentId)
      .where("classroom_students.primary", "=", true)
      .where("classroom_students.left_at", "is", null)
      .where("classrooms.status", "=", "active")
      .select(["schools.name", "schools.sigle", "drenas.name as drenaName", "schools.school_type as schoolType"])
      .executeTakeFirst()
    return row ? { ...row, sigle: row.sigle === null || isBlank(row.sigle) ? null : row.sigle } : null
  }
}
