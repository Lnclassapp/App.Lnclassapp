import { db } from "@lnclass/db"
import { CockpitRules } from "@lnclass/domain/analytics/entities/cockpit-rules"
import { SchoolYear } from "@lnclass/domain/classroom/entities/school-year"
import type { TeacherGettingStartedFacts } from "@lnclass/domain/classroom/entities/teacher-getting-started"
import { type CalendarDate, toCalendarDate } from "@lnclass/domain/shared/calendar-date"
import { systemClock } from "@lnclass/domain/shared/clock"

/** Les faits de la liste de démarrage de l'accueil enseignant : lit les événements existants, n'en écrit aucun. Cinq requêtes au plus. */
export class TeacherGettingStartedQuery {
  /** Classe active : 5 élèves distincts ont terminé un exercice dans une même classe (la définition du Cockpit). */
  static readonly ACTIVE_CLASS_LEARNERS = CockpitRules.ACTIVE_CLASS_MIN_LEARNERS

  /** schoolId : l'établissement courant (ADR-0094 §4.6) ; today : fixe l'année scolaire (ADR-0041). */
  async call(input: { teacherId: number; schoolId: number; today?: CalendarDate }): Promise<TeacherGettingStartedFacts> {
    const { teacherId, schoolId, today = toCalendarDate(systemClock.now()) } = input
    const classrooms = await db()
      .selectFrom("classrooms")
      .innerJoin("teacher_classrooms", "teacher_classrooms.classroom_id", "classrooms.id")
      .where("teacher_classrooms.teacher_id", "=", teacherId)
      .where("classrooms.school_id", "=", schoolId)
      .where("classrooms.status", "=", "active")
      .where("classrooms.school_year", "=", SchoolYear.current(today))
      .orderBy("classrooms.id")
      .select(["classrooms.id", "classrooms.public_id"])
      .execute()
    const ids = classrooms.map(({ id }) => id)
    const events = await ownEvents(teacherId)
    return {
      classrooms: ids.length,
      linkShared: events.has("class_link_shared"),
      students: await studentsCount(ids),
      // L'événement, puis les devoirs donnés avant qu'ils soient journalisés.
      firstAssignment: events.has("assignment_created") || (await hasAssigned(teacherId)),
      activeClass: await hasActiveClass(ids),
      firstClassroomPublicId: classrooms[0]?.public_id ?? null,
    }
  }
}

async function ownEvents(teacherId: number): Promise<Set<string>> {
  const rows = await db()
    .selectFrom("analytics_events")
    .where("user_id", "=", teacherId)
    .where("name", "in", ["class_link_shared", "assignment_created"])
    .select("name")
    .distinct()
    .execute()
  return new Set(rows.map(({ name }) => name))
}

async function hasAssigned(teacherId: number): Promise<boolean> {
  const given = db().selectFrom("classroom_assignments").where("assigned_by_id", "=", teacherId).select("id").limit(1)
  return (await given.executeTakeFirst()) !== undefined
}

/** Présents : adhésion non quittée, compte non anonymisé (ADR-0072 §4.4) ; un élève de deux classes compte une fois. */
async function studentsCount(classroomIds: number[]): Promise<number> {
  if (classroomIds.length === 0) return 0
  const { count } = await db()
    .selectFrom("classroom_students")
    .innerJoin("users", "users.id", "classroom_students.student_id")
    .where("classroom_students.classroom_id", "in", classroomIds)
    .where("classroom_students.left_at", "is", null)
    .where("users.anonymized_at", "is", null)
    .select((eb) => eb.fn.count<number>("classroom_students.student_id").distinct().as("count"))
    .executeTakeFirstOrThrow()
  return count
}

async function hasActiveClass(classroomIds: number[]): Promise<boolean> {
  if (classroomIds.length === 0) return false
  const active = await db()
    .selectFrom("analytics_events")
    .where("name", "=", "exercise_completed")
    .where("role", "=", "student")
    .where("classroom_id", "in", classroomIds)
    .where("user_id", "is not", null)
    .groupBy("classroom_id")
    .having((eb) => eb(eb.fn.count<number>("user_id").distinct(), ">=", TeacherGettingStartedQuery.ACTIVE_CLASS_LEARNERS))
    .select("classroom_id")
    .execute()
  return active.length > 0
}
