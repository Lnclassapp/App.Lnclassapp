import { db, sql } from "@lnclass/db"
import type { AdoptionWindow, AdoptionWindowSpan } from "@lnclass/domain/school/entities/adoption-window"
import type { TeacherAdoptionTeacher } from "@lnclass/domain/school/entities/teacher-adoption"
import { addDays, startOfDay, toCalendarDate } from "@lnclass/domain/shared/calendar-date"
import type { SqlBool } from "kysely"
import { TeacherMaterialsQuery } from "#server/infrastructure/identity/queries/teacher-materials-query.ts"
import type { SchoolTeachersQueryRow } from "./school-teachers-query.ts"
import { anyId, anyText, countAll, countsBy } from "./sql.ts"

type Classrooms = { schoolId: number; schoolYear: string }

/**
 * Lectures de l'accueil de la direction sur la fenêtre des 7 derniers jours ; une requête par lecture, quel que soit le volume,
 * jamais d'événement d'un autre établissement.
 */
export class DirectionWindowQuery {
  /** { public_id de classe => devoirs donnés dans la fenêtre } */
  async assignmentsGiven(input: Classrooms & { span: AdoptionWindowSpan }): Promise<Map<string, number>> {
    return countsBy(await givenIn(input).select(["classrooms.public_id as key", countAll]).execute())
  }

  /**
   * { public_id de classe => (devoir, élève présent) rendus } parmi les devoirs donnés dans la fenêtre : une copie rendue est une
   * session terminée, comptée une fois par (devoir, élève) même si l'élève a fait l'exercice deux fois (ADR-0072 §4.4).
   */
  async handedIn(input: Classrooms & { span: AdoptionWindowSpan }): Promise<Map<string, number>> {
    return countsBy(
      await givenIn(input)
        .innerJoin("exercise_sessions", (join) =>
          join
            .onRef("exercise_sessions.classroom_assignment_id", "=", "classroom_assignments.id")
            .on("exercise_sessions.status", "=", "completed"),
        )
        .innerJoin("classroom_students", (join) =>
          join
            .onRef("classroom_students.classroom_id", "=", "classroom_assignments.classroom_id")
            .onRef("classroom_students.student_id", "=", "exercise_sessions.student_id")
            .on("classroom_students.left_at", "is", null),
        )
        .innerJoin("users", (join) => join.onRef("users.id", "=", "exercise_sessions.student_id").on("users.anonymized_at", "is", null))
        .select("classrooms.public_id as key")
        .select(sql<number>`COUNT(DISTINCT (classroom_assignments.id, exercise_sessions.student_id))`.as("count"))
        .execute(),
    )
  }

  /**
   * Élèves présents distincts qui ont terminé un exercice dans la fenêtre, et dans les 7 jours d'avant. Une session donnée par un
   * devoir compte dans l'établissement de ce devoir seulement (un élève inscrit dans deux établissements ne travaille pas pour
   * l'autre) ; une session sans devoir (entraînement libre) n'appartient à aucun et suit l'élève présent.
   */
  async studentsWorked(input: Classrooms & { window: AdoptionWindow }): Promise<{ current: number; previous: number }> {
    const { schoolId, schoolYear, window } = input
    const from = startOfDay(window.current.from)
    return db()
      .selectFrom("exercise_sessions")
      .innerJoin("users", (join) => join.onRef("users.id", "=", "exercise_sessions.student_id").on("users.anonymized_at", "is", null))
      .innerJoin("classroom_students", (join) =>
        join.onRef("classroom_students.student_id", "=", "exercise_sessions.student_id").on("classroom_students.left_at", "is", null),
      )
      .innerJoin("classrooms", "classrooms.id", "classroom_students.classroom_id")
      .leftJoin("classroom_assignments", "classroom_assignments.id", "exercise_sessions.classroom_assignment_id")
      .leftJoin("classrooms as assignment_classrooms", "assignment_classrooms.id", "classroom_assignments.classroom_id")
      .where("exercise_sessions.status", "=", "completed")
      .where("exercise_sessions.completed_at", ">=", startOfDay(window.previous.from))
      .where("exercise_sessions.completed_at", "<", startOfDay(addDays(window.current.to, 1)))
      .where("classrooms.school_id", "=", schoolId)
      .where("classrooms.school_year", "=", schoolYear)
      .where("classrooms.status", "=", "active")
      .where(sql<SqlBool>`(exercise_sessions.classroom_assignment_id IS NULL OR assignment_classrooms.school_id = ${schoolId})`)
      .select([
        sql<number>`COUNT(DISTINCT exercise_sessions.student_id) FILTER (WHERE exercise_sessions.completed_at >= ${from})`.as("current"),
        sql<number>`COUNT(DISTINCT exercise_sessions.student_id) FILTER (WHERE exercise_sessions.completed_at < ${from})`.as("previous"),
      ])
      .executeTakeFirstOrThrow()
  }

  /**
   * rows : celles de la page « Enseignants » (sa définition, retirés exclus) ; dans l'ordre reçu. lastAssignmentOn : le dernier
   * `assignment_created` de l'enseignant sur une classe de cet établissement.
   */
  async teachers({ schoolId, rows }: { schoolId: number; rows: readonly SchoolTeachersQueryRow[] }): Promise<TeacherAdoptionTeacher[]> {
    const links = await db()
      .selectFrom("teacher_schools")
      .innerJoin("users", "users.id", "teacher_schools.teacher_id")
      .where("teacher_schools.school_id", "=", schoolId)
      .where("users.public_id", "=", anyText(rows.map(({ publicId }) => publicId)))
      .select(["users.public_id", "teacher_schools.teacher_id", "teacher_schools.created_at"])
      .execute()
    const events = await db()
      .selectFrom("analytics_events")
      .where("name", "=", "assignment_created")
      .where("school_id", "=", schoolId)
      .where("user_id", "=", anyId(links.map((link) => link.teacher_id)))
      .groupBy("user_id")
      .select(({ fn }) => ["user_id", fn.max("occurred_on").as("last")])
      .execute()
    const last = new Map(events.map((event) => [event.user_id, event.last]))
    const linkOf = new Map(links.map((link) => [link.public_id, link]))
    return rows.map((row) => {
      const link = linkOf.get(row.publicId)
      if (!link) throw new Error("enseignant sans rattachement à cet établissement")
      return {
        publicId: row.publicId,
        firstName: row.firstName,
        name: row.name,
        material: TeacherMaterialsQuery.label(row.materials),
        classroomsCount: row.classroomNames.length,
        lastAssignmentOn: last.get(link.teacher_id) ?? null,
        joinedOn: toCalendarDate(link.created_at),
      }
    })
  }
}

/** Les devoirs des classes actives de l'année, du premier jour inclus au lendemain du dernier exclu, groupés par classe. */
const givenIn = ({ schoolId, schoolYear, span }: Classrooms & { span: AdoptionWindowSpan }) =>
  db()
    .selectFrom("classroom_assignments")
    .innerJoin("classrooms", "classrooms.id", "classroom_assignments.classroom_id")
    .where("classrooms.school_id", "=", schoolId)
    .where("classrooms.school_year", "=", schoolYear)
    .where("classrooms.status", "=", "active")
    .where("classroom_assignments.assigned_at", ">=", startOfDay(span.from))
    .where("classroom_assignments.assigned_at", "<", startOfDay(addDays(span.to, 1)))
    .groupBy("classrooms.public_id")
