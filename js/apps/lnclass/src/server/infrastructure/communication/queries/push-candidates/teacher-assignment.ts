import { db, sql } from "@lnclass/db"
import { SchoolYear } from "@lnclass/domain/classroom/entities/school-year"
import { SessionDays } from "@lnclass/domain/classroom/entities/session-days"
import { PushCandidate } from "@lnclass/domain/communication/entities/push-candidate"
import { TeacherReminder } from "@lnclass/domain/communication/entities/teacher-reminder"
import type { PushCandidatesPort } from "@lnclass/domain/communication/ports/push-candidates-port"
import { addDays, type CalendarDate, startOfDay, toCalendarDate, weekday } from "@lnclass/domain/shared/calendar-date"
import { Subscribers } from "./subscribers.ts"

type Waiting = { teacherId: number; level: string; series: string | null; elsewhere: boolean }

/**
 * L'un des appareils abonnés est sur un autre établissement que celui de la classe : ses écrans ne la montrent pas (ADR-0094).
 * Même règle que `currentOrPrimarySchool` : l'établissement de la session s'il est encore le sien, sinon le principal.
 */
const ELSEWHERE = sql<boolean>`EXISTS (
  SELECT 1 FROM push_subscriptions LEFT JOIN sessions ON sessions.id = push_subscriptions.session_id
  WHERE push_subscriptions.user_id = teacher_classrooms.teacher_id AND classrooms.school_id IS DISTINCT FROM (
    SELECT teacher_schools.school_id FROM teacher_schools
    WHERE teacher_schools.teacher_id = push_subscriptions.user_id
      AND (teacher_schools."primary" OR teacher_schools.school_id = sessions.current_school_id)
    ORDER BY teacher_schools.school_id = sessions.current_school_id DESC NULLS LAST LIMIT 1))`

async function isHoliday(today: CalendarDate): Promise<boolean> {
  const period = await db()
    .selectFrom("school_holidays")
    .where("starts_on", "<=", today)
    .where("ends_on", ">=", today)
    .select("id")
    .limit(1)
    .executeTakeFirst()
  return period !== undefined
}

/**
 * Les classes suivies par l'enseignant, tous établissements, qui ont cours avec lui aujourd'hui, ont au moins un élève et n'ont reçu
 * de lui aucun exercice ce jour. L'exercice d'un collègue ne compte pas : c'est une autre matière.
 */
const waitingClassrooms = (teacherIds: readonly number[], today: CalendarDate): Promise<Waiting[]> =>
  db()
    .selectFrom("teacher_classrooms")
    .innerJoin("classrooms", "classrooms.id", "teacher_classrooms.classroom_id")
    .innerJoin("levels", "levels.id", "classrooms.level_id")
    .leftJoin("series", "series.id", "classrooms.series_id")
    .innerJoin("classroom_session_days", (join) =>
      join
        .onRef("classroom_session_days.classroom_id", "=", "teacher_classrooms.classroom_id")
        .onRef("classroom_session_days.teacher_id", "=", "teacher_classrooms.teacher_id"),
    )
    .where("teacher_classrooms.teacher_id", "in", teacherIds)
    .where("classroom_session_days.weekday", "=", weekday(today))
    // La base accepte encore un ancien samedi, que l'écran de la classe ne montre plus.
    .where("classroom_session_days.weekday", "in", SessionDays.WEEKDAYS)
    .where("classrooms.status", "=", "active")
    .where("classrooms.school_year", "=", SchoolYear.current(today))
    .where(({ exists, not, selectFrom }) =>
      not(
        exists(
          selectFrom("classroom_assignments")
            .whereRef("classroom_assignments.classroom_id", "=", "classrooms.id")
            .whereRef("classroom_assignments.assigned_by_id", "=", "teacher_classrooms.teacher_id")
            .where("classroom_assignments.status", "=", "active")
            .where("classroom_assignments.assigned_at", ">=", startOfDay(today))
            .where("classroom_assignments.assigned_at", "<", startOfDay(addDays(today, 1)))
            .select("classroom_assignments.id"),
        ),
      ),
    )
    .where(({ exists, selectFrom }) =>
      exists(
        selectFrom("classroom_students")
          .innerJoin("users", "users.id", "classroom_students.student_id")
          .whereRef("classroom_students.classroom_id", "=", "classrooms.id")
          .where("classroom_students.left_at", "is", null)
          .where("users.anonymized_at", "is", null)
          .select("classroom_students.id"),
      ),
    )
    .orderBy("teacher_classrooms.teacher_id")
    .orderBy("classrooms.id")
    .select(["teacher_classrooms.teacher_id as teacherId", "levels.slug as level", "series.slug as series"])
    .select(ELSEWHERE.as("elsewhere"))
    .execute()

/**
 * Une classe d'un autre établissement : « Mon compte », où l'on en change. Sinon, une seule classe : les leçons de son niveau,
 * d'où l'exercice se donne ; plusieurs : l'accueil, qui les montre toutes.
 */
function screenFor(classrooms: readonly Waiting[]): string {
  if (classrooms.some(({ elsewhere }) => elsewhere)) return "/teachers/menu"
  const [only, ...others] = classrooms
  if (!only || others.length > 0) return "/teachers"
  return `/courses?${new URLSearchParams({ level: only.level, ...(only.series !== null && { series: only.series }) })}`
}

/** Motif teacher_assignment : à 10 h, 14 h et 19 h, un seul rappel par enseignant, avec le nombre de ses classes sans exercice. */
export class TeacherAssignment implements PushCandidatesPort {
  async for({ now, userIds = null }: { now: Date; userIds?: readonly number[] | null }): Promise<PushCandidate[]> {
    const slot = TeacherReminder.slotAt(now)
    if (slot === null) return []
    const today = toCalendarDate(now)
    const teacherIds = await Subscribers.userIds(userIds, "teacher")
    if (teacherIds.length === 0 || (await isHoliday(today))) return []

    const byTeacher = Map.groupBy(await waitingClassrooms(teacherIds, today), ({ teacherId }) => teacherId)
    return [...byTeacher].map(
      ([userId, classrooms]) =>
        new PushCandidate({
          userId,
          motive: "teacher_assignment",
          // Un par créneau : deux passages dans la même heure n'en envoient qu'un.
          objectKey: `teacher_assignment:${today}:${slot.hour}`,
          url: screenFor(classrooms),
          variables: { count: classrooms.length },
          validUntil: slot.endsAt,
        }),
    )
  }
}
