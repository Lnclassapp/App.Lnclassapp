import { db } from "@lnclass/db"
import { type MaterialTag, TeacherMaterialsQuery } from "#server/infrastructure/identity/queries/teacher-materials-query.ts"
import { currentSchoolYear, fullName } from "./sql.ts"

export type SchoolTeacher = { publicId: string; firstName: string; name: string }
/** materials : les matières de l'enseignant dans cet établissement (ADR-0103). */
export type SchoolTeachersQueryRow = SchoolTeacher & { materials: MaterialTag[]; classroomNames: string[] }
export type SchoolTeachersQueryOverview = { schoolName: string | null; teachers: SchoolTeachersQueryRow[] }

/** « Enseignants » de la direction. Un enseignant en attente n'a pas de ligne teacher_schools (ADR-0063) : il n'en est pas. */
export class SchoolTeachersQuery {
  /** schoolId vient toujours du compte de la direction (ADR-0065), jamais de l'adresse. */
  async call({
    schoolId,
    schoolYear = currentSchoolYear(),
  }: {
    schoolId: number
    schoolYear?: string
  }): Promise<SchoolTeachersQueryOverview> {
    const classrooms = await classroomNames(schoolId, schoolYear)
    const rows = await teachersOf(schoolId)
      .orderBy("users.last_name")
      .orderBy("users.first_name")
      .select(["teacher_schools.teacher_id", TeacherMaterialsQuery.column("teacher_schools").as("tags")])
      .execute()
    const school = await db().selectFrom("schools").where("id", "=", schoolId).select("name").executeTakeFirst()
    return {
      schoolName: school?.name ?? null,
      teachers: rows.map(({ teacher_id, tags, ...row }) => ({
        ...row,
        materials: TeacherMaterialsQuery.fromJson(tags),
        classroomNames: (classrooms.get(teacher_id) ?? []).map(({ name }) => name),
      })),
    }
  }

  /**
   * La confirmation « Retirer » (UDR-0056), lue après la policy du retrait : un enseignant rattaché à cet établissement, non anonymisé,
   * ceux-là mêmes que DetachTeacher retirerait.
   */
  async teacher({ schoolId, publicId }: { schoolId: number; publicId: string }): Promise<SchoolTeacher | null> {
    const row = await teachersOf(schoolId).where("users.public_id", "=", publicId).where("users.role", "=", "teacher").executeTakeFirst()
    return row ?? null
  }
}

const teachersOf = (schoolId: number) =>
  db()
    .selectFrom("teacher_schools")
    .innerJoin("users", "users.id", "teacher_schools.teacher_id")
    .where("teacher_schools.school_id", "=", schoolId)
    .where("users.anonymized_at", "is", null)
    .select(["users.public_id as publicId", "users.first_name as firstName", fullName().as("name")])

async function classroomNames(schoolId: number, schoolYear: string) {
  const rows = await db()
    .selectFrom("teacher_classrooms")
    .innerJoin("classrooms", "classrooms.id", "teacher_classrooms.classroom_id")
    .innerJoin("levels", "levels.id", "classrooms.level_id")
    .where("classrooms.school_id", "=", schoolId)
    .where("classrooms.school_year", "=", schoolYear)
    .where("classrooms.status", "=", "active")
    .orderBy("levels.position")
    .orderBy("classrooms.name")
    .select(["teacher_classrooms.teacher_id", "classrooms.name"])
    .execute()
  return Map.groupBy(rows, (row) => row.teacher_id)
}
