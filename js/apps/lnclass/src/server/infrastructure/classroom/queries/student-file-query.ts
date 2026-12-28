import { db } from "@lnclass/db"
import { Comprehension, type Trend } from "@lnclass/domain/assessment/entities/comprehension"
import { type BadgeLevel, Grading, type Mastery } from "@lnclass/domain/assessment/entities/grading"
import { RosterGrade } from "@lnclass/domain/classroom/entities/roster-grade"
import { Contact } from "@lnclass/domain/identity/entities/contact"
import { type CalendarDate, toCalendarDate } from "@lnclass/domain/shared/calendar-date"
import { systemClock } from "@lnclass/domain/shared/clock"
import { AssignmentScores } from "#server/infrastructure/assessment/queries/assignment-scores.ts"
import { Medals } from "#server/infrastructure/assessment/queries/medals.ts"
import { PhotoVersions } from "#server/infrastructure/identity/queries/photo-versions.ts"
import { anyId } from "#server/infrastructure/school/queries/sql.ts"
import { AssignmentFollowUpQuery } from "./assignment-follow-up-query.ts"
import { ClassroomOverviewQuery } from "./classroom-overview-query.ts"

/** contact : masqué (ADR-0083 §4.4 bis) ; joinedVia : le canal d'arrivée (StudentArrivalChannel). */
export type StudentFileStudent = {
  publicId: string
  displayName: string
  contact: string | null
  photoVersion: string | null
  joinedAt: Date
  joinedVia: string
  newcomer: boolean
}
export type StudentFileCounts = { done: number; late: number; pending: number; assigned: number }
/**
 * status : done, late (rendu en retard), pending, overdue (pas fait, échéance passée). doneOn, best, category, trend, sessionsCount,
 * bestSessionPublicId : null sans session faite ; trend null à une session. medal : gagnée par une session de cette assignation, null
 * sans elle (copie vide, ou gagnée ailleurs).
 */
export type StudentFileAssignmentRow = {
  publicId: string
  exerciseTitle: string
  materialName: string
  materialCategory: string
  dueOn: CalendarDate | null
  status: "done" | "late" | "pending" | "overdue"
  doneOn: CalendarDate | null
  best: number | null
  category: Mastery | null
  trend: Trend | null
  sessionsCount: number | null
  bestSessionPublicId: string | null
  medal: BadgeLevel | null
}
export type StudentFileSelfPracticeRow = {
  sessionPublicId: string
  exerciseTitle: string
  materialName: string
  materialCategory: string
  scorePercent: number
  completedAt: Date
  medal: BadgeLevel | null
}
/** classGrade, classBadge : « Moyenne 14/20 · Or », la règle de la liste de la classe ; null sans exercice fait. */
export type StudentFile = {
  student: StudentFileStudent
  counts: StudentFileCounts
  badgeCounts: Record<BadgeLevel, number>
  assignments: StudentFileAssignmentRow[]
  selfPractice: StudentFileSelfPracticeRow[]
  selfPracticeTotal: number
  classGrade: number | null
  classBadge: BadgeLevel | null
}

/** La fiche d'un élève présent dans sa classe (CL-13, AS-24). À lire après ReadClassroomPolicy (showRoster) seulement. */
export class StudentFileQuery {
  /** ADR-0097 §4.4 : la fenêtre de « fait seul » de la fiche, aujourd'hui compris, et ses lignes au plus. */
  static readonly SELF_PRACTICE_DAYS = 30
  static readonly SELF_PRACTICE_LIMIT = 20

  /** null : élève parti, anonymisé, d'une autre classe ou inconnu. teacherId : ne lit que les devoirs de ses matières. */
  async call(input: {
    classroomPublicId: string
    studentPublicId: string
    teacherId?: number | null
    today?: CalendarDate
  }): Promise<StudentFile | null> {
    const now = systemClock.now()
    const today = input.today ?? toCalendarDate(now)
    const classroom = await db()
      .selectFrom("classrooms")
      .where("public_id", "=", input.classroomPublicId)
      .select(["id", "school_id"])
      .executeTakeFirst()
    if (!classroom) return null
    const student = await AssignmentFollowUpQuery.presentStudents(classroom.id)
      .where("users.public_id", "=", input.studentPublicId)
      .select([
        "users.id",
        "users.public_id as publicId",
        "users.first_name as firstName",
        "users.last_name as lastName",
        "users.contact",
        "classroom_students.joined_at as joinedAt",
        "classroom_students.joined_via as joinedVia",
      ])
      .executeTakeFirst()
    if (!student) return null
    const { id, publicId, joinedAt, joinedVia } = student
    const materialIds = await ClassroomOverviewQuery.teacherMaterialIds(input.teacherId ?? null, classroom.school_id)
    const assignments = await assignmentRows(classroom.id, id, today, materialIds)
    const medals = assignments.flatMap(({ medal }) => medal ?? [])
    return {
      student: {
        publicId,
        displayName: `${student.firstName} ${student.lastName}`,
        contact: Contact.mask(student.contact),
        photoVersion: (await PhotoVersions.for({ userIds: [id] })).get(id) ?? null,
        joinedAt,
        joinedVia,
        newcomer: joinedAt.getTime() > now.getTime() - ClassroomOverviewQuery.NEW_FOR,
      },
      counts: countsOf(assignments),
      badgeCounts: badgeCounts(medals),
      assignments,
      ...(await selfPractice(id, today)),
      ...standing(assignments, medals),
    }
  }
}

/** La moyenne des meilleurs scores sur 20 et le badge de classe qu'elle donne ; sans médaille gagnée dans la classe, « Pas encore ». */
function standing(assignments: StudentFileAssignmentRow[], medals: BadgeLevel[]): Pick<StudentFile, "classGrade" | "classBadge"> {
  const scores = assignments.flatMap(({ best }) => best ?? [])
  if (scores.length === 0) return { classGrade: null, classBadge: null }
  return {
    classGrade: RosterGrade.gradeFor(scores.reduce((sum, score) => sum + score, 0) / scores.length),
    classBadge: Grading.classBadgeFor({ scores, allPerfect: scores.every(Grading.isPerfect), hasMedal: medals.length > 0 }),
  }
}

/** Les assignations actives, dans l'ordre de la page de la classe (UDR-0062 §3.4) ; scores et première session faite : les définitions du suivi. */
async function assignmentRows(
  classroomId: number,
  studentId: number,
  today: CalendarDate,
  materialIds: number[] | null,
): Promise<StudentFileAssignmentRow[]> {
  let scope = AssignmentFollowUpQuery.exerciseAssignments()
    .where("classroom_assignments.classroom_id", "=", classroomId)
    .where("classroom_assignments.status", "=", "active")
  if (materialIds !== null) scope = scope.where("courses.material_id", "=", anyId(materialIds))
  const rows = await scope
    .orderBy("classroom_assignments.due_on", (order) => order.asc().nullsLast())
    .orderBy("classroom_assignments.assigned_at", "desc")
    .orderBy("classroom_assignments.id", "desc")
    .select([
      "classroom_assignments.id",
      "classroom_assignments.public_id as publicId",
      "exercises.title as exerciseTitle",
      "materials.name as materialName",
      "materials.category as materialCategory",
      "classroom_assignments.due_on as dueOn",
    ])
    .execute()
  if (rows.length === 0) return []
  const assignmentIds = rows.map(({ id }) => id)
  const scores = await AssignmentScores.for({ classroomId, assignmentIds, studentId })
  const sessions = await sessionPublicIds([...scores.values()].flatMap((students) => students[0]?.bestSessionId ?? []))
  const medals = await Medals.byAssignment({ assignmentIds, studentIds: [studentId] })
  const firsts = await AssignmentFollowUpQuery.firstDone(classroomId, assignmentIds)
    .where("exercise_sessions.student_id", "=", studentId)
    .execute()
  const doneOnOf = new Map(firsts.map((first) => [first.assignment_id, first.done_on]))
  return rows.map(({ id, ...row }): StudentFileAssignmentRow => {
    const { dueOn } = row
    const medal = medals.get(id)?.get(studentId) ?? null
    const doneOn = doneOnOf.get(id)
    const student = scores.get(id)?.[0]
    if (!student || doneOn === undefined) {
      const status = dueOn !== null && dueOn < today ? "overdue" : "pending"
      return { ...row, ...NOT_DONE, status, medal }
    }
    const best = Math.max(...student.scores)
    return {
      ...row,
      status: dueOn !== null && doneOn > dueOn ? "late" : "done",
      doneOn,
      best,
      category: Comprehension.categoryFor(best),
      trend: Comprehension.trendFor(student.scores),
      sessionsCount: student.scores.length,
      bestSessionPublicId: sessions.get(student.bestSessionId) ?? null,
      medal,
    }
  })
}

const NOT_DONE = { doneOn: null, best: null, category: null, trend: null, sessionsCount: null, bestSessionPublicId: null }

async function sessionPublicIds(ids: number[]): Promise<Map<number, string>> {
  const rows = await db().selectFrom("exercise_sessions").where("id", "=", anyId(ids)).select(["id", "public_id"]).execute()
  return new Map(rows.map((row) => [row.id, row.public_id]))
}

function countsOf(assignments: StudentFileAssignmentRow[]): StudentFileCounts {
  const late = assignments.filter(({ status }) => status === "late").length
  const done = late + assignments.filter(({ status }) => status === "done").length
  return { done, late, pending: assignments.length - done, assigned: assignments.length }
}

/** Un palier par médaille gagnée par une session d'une assignation active de la classe, jamais d'une autre classe (ADR-0097 §4.5). */
function badgeCounts(medals: BadgeLevel[]): Record<BadgeLevel, number> {
  const counts = { bronze: 0, silver: 0, gold: 0, diamond: 0 }
  for (const medal of medals) counts[medal] += 1
  return counts
}

/** « Fait seul » (ADR-0089 §4.2) : la définition de la liste des élèves ; medal : celle de la session, rien pour une copie vide. */
async function selfPractice(studentId: number, today: CalendarDate): Promise<Pick<StudentFile, "selfPractice" | "selfPracticeTotal">> {
  const practice = ClassroomOverviewQuery.selfPractice(today, { days: StudentFileQuery.SELF_PRACTICE_DAYS })
    .where("exercise_sessions.student_id", "=", studentId)
    .innerJoin("exercises", "exercises.id", "exercise_sessions.exercise_id")
    .innerJoin("courses", "courses.id", "exercises.course_id")
    .innerJoin("materials", "materials.id", "courses.material_id")
  const rows = await practice
    .orderBy("exercise_sessions.completed_at", "desc")
    .orderBy("exercise_sessions.id", "desc")
    .limit(StudentFileQuery.SELF_PRACTICE_LIMIT)
    .select([
      "exercise_sessions.public_id as sessionPublicId",
      "exercises.title as exerciseTitle",
      "materials.name as materialName",
      "materials.category as materialCategory",
      "exercise_sessions.score_percent as scorePercent",
      "exercise_sessions.completed_at as completedAt",
      Medals.EARNED_SQL.as("earned"),
    ])
    .$narrowType<{ scorePercent: number; completedAt: Date }>()
    .execute()
  const { total } = await practice.select((eb) => eb.fn.countAll<number>().as("total")).executeTakeFirstOrThrow()
  return {
    selfPractice: rows.map(({ earned, ...row }) => ({ ...row, medal: Grading.sessionMedal(row.scorePercent, { earned }) })),
    selfPracticeTotal: total,
  }
}
