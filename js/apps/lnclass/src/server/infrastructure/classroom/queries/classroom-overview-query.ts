import { db, sql } from "@lnclass/db"
import { type BadgeLevel, Grading } from "@lnclass/domain/assessment/entities/grading"
import { RosterGrade } from "@lnclass/domain/classroom/entities/roster-grade"
import { SessionDays } from "@lnclass/domain/classroom/entities/session-days"
import { Contact } from "@lnclass/domain/identity/entities/contact"
import { addDays, type CalendarDate, startOfDay, toCalendarDate } from "@lnclass/domain/shared/calendar-date"
import { systemClock } from "@lnclass/domain/shared/clock"
import { AssignmentScores } from "#server/infrastructure/assessment/queries/assignment-scores.ts"
import {
  type ComprehensionSummary,
  ComprehensionSummaryQuery,
} from "#server/infrastructure/assessment/queries/comprehension-summary-query.ts"
import { Medals } from "#server/infrastructure/assessment/queries/medals.ts"
import { PhotoVersions } from "#server/infrastructure/identity/queries/photo-versions.ts"
import { TextSearch } from "#server/infrastructure/shared/text-search.ts"
import { AssignmentFollowUpQuery, type Counts } from "./assignment-follow-up-query.ts"

const DAY_MS = 86_400_000
/** Le paramètre `badge=` de la liste (UDR enseignant §3.5) ; « none » : les élèves « Pas encore ». */
const NO_BADGE = "none"
const BADGE_FILTERS = [...Grading.BADGE_ORDER, NO_BADGE] as const
export type BadgeFilter = (typeof BADGE_FILTERS)[number]
/** Le paramètre `state=` de la liste : les élèves en retard, ceux à jour ; un seul filtre à la fois. */
const STATE_FILTERS = ["late", "up_to_date"] as const
export type StateFilter = (typeof STATE_FILTERS)[number]

/**
 * lastSessionPublicId : la dernière session terminée, dont l'enseignant ouvre le résultat. photoVersion : null sans photo (ADR-0060).
 * contact : toujours masqué (« 07 •• •• •• 04 »), pour tout lecteur ; le numéro complet ne quitte pas cette requête (ADR-0083 §4.4 bis).
 * newcomer : arrivé depuis moins de NEW_FOR (ADR-0085 §4.4). selfPracticeCount : sessions « fait seul » des 7 derniers jours (ADR-0089 §4.2).
 * grade : la note sur 20 dans la classe, null sans exercice assigné fait. badge : le badge de classe, null pour « Pas encore ».
 * doneCount, lateCount, assignedCount : « 9 faits sur 18 · 1 en retard » ; en retard = pas fait et échu (dueOn avant today).
 */
export type StudentRow = {
  publicId: string
  displayName: string
  contact: string | null
  lastScorePercent: number | null
  lastSessionPublicId: string | null
  photoVersion: string | null
  joinedVia: string
  newcomer: boolean
  selfPracticeCount: number
  grade: number | null
  badge: BadgeLevel | null
  doneCount: number
  lateCount: number
  assignedCount: number
}
/** counts et comprehension : null sans showFollowUp (FollowAssignmentPolicy, ADR-0072 §4.5, ADR-0079). */
export type AssignmentRow = {
  publicId: string
  exerciseTitle: string
  materialName: string
  materialCategory: string
  dueOn: CalendarDate | null
  counts: Counts | null
  comprehension: ComprehensionSummary | null
  exerciseType: string
  materialSlug: string
}
/** materialSlug : une bande par matière pour l'enseignant de plusieurs matières (UDR-0127 §3.1). */
export type ClassroomOverviewQueryCourseRow = {
  slug: string
  name: string
  subtitle: string | null
  levelName: string
  seriesName: string | null
  materialName: string
  materialCategory: string
  essentialsCount: number
  materialSlug: string
}

/**
 * students : null sans showRoster (ReadClassroomPolicy) : la liste nominative n'est alors même pas lue. badgeFilter, stateFilter : le
 * filtre retenu, null pour « Tous » ou un filtre inconnu. studentsTotal : les élèves du filtre qui répondent à la recherche.
 * notYetTotal : ceux de toute la classe sans médaille. lateTotal, upToDateTotal : toute la classe, quels que soient recherche et filtre ;
 * null sans exercice assigné. newStudentsCount : les nouveaux de toute la classe.
 */
type Roster = {
  students: StudentRow[] | null
  studentsTotal: number | null
  badgeFilter: BadgeFilter | null
  stateFilter: StateFilter | null
  lateTotal: number | null
  upToDateTotal: number | null
  notYetTotal: number | null
}
/**
 * sessionDays : jours (1 = lundi … 5 = vendredi) de l'enseignant pour la classe, [] s'il ne les a pas renseignés ; null pour l'équipe.
 * noMaterial : l'enseignant n'a déclaré aucune matière dans l'établissement de la classe (faux pour l'équipe).
 */
export type Overview = Roster & {
  newStudentsCount: number | null
  sessionDays: number[] | null
  assignments: AssignmentRow[]
  courses: ClassroomOverviewQueryCourseRow[]
  schoolSigle: string | null
  noMaterial: boolean
}

type Standing = { grade: number | null; badge: BadgeLevel | null; done: number; late: number }
type Totals = { assigned: number; overdue: number }
type MaterialIds = number[] | null
type RosterInput = {
  classroomId: number
  search: string | null
  since: Date
  today: CalendarDate
  badge: string | null
  state: string | null
  materialIds: MaterialIds
}

const NO_ROSTER: Roster = {
  students: null,
  studentsTotal: null,
  badgeFilter: null,
  stateFilter: null,
  lateTotal: null,
  upToDateTotal: null,
  notYetTotal: null,
}

const anyOf = (ids: readonly number[]) => sql<number>`ANY(${ids}::bigint[])`
const allOf = (ids: readonly number[]) => sql<number>`ALL(${ids}::bigint[])`

/** Le corps de la page d'une classe (CL-10). */
export class ClassroomOverviewQuery {
  /** ADR-0085 §4.4 : un élève est « nouveau » pendant 7 jours après son arrivée (en millisecondes). */
  static readonly NEW_FOR = 7 * DAY_MS
  /** ADR-0089 §4.2 : la fenêtre de « fait seul », aujourd'hui compris. */
  static readonly SELF_PRACTICE_DAYS = 7
  static readonly NO_BADGE = NO_BADGE
  static readonly BADGE_FILTERS = BADGE_FILTERS
  static readonly STATE_FILTERS = STATE_FILTERS

  /**
   * UDR-0081 §3.7 : les nouveaux d'abord, du plus récent au plus ancien ; les autres (NULL) gardent l'ordre par nom.
   * À trier « desc nulls last ».
   */
  static readonly newcomersFirst = (since: Date) =>
    sql<Date | null>`CASE WHEN classroom_students.joined_at > ${since} THEN classroom_students.joined_at END`

  /**
   * teacherId : l'enseignant qui regarde (ses jours, ses matières dans l'établissement de la classe, ADR-0103 ; il ne lit que les
   * devoirs de ses matières : liste, retards, notes et badges) ; null pour l'équipe, qui voit toutes les matières. badge : inconnu ou
   * absent, toute la classe. state : sans effet si un badge est demandé. null : classe inconnue.
   */
  async call(input: {
    publicId: string
    showRoster: boolean
    search?: string | null
    teacherId?: number | null
    showFollowUp?: boolean
    today?: CalendarDate
    badge?: string | null
    state?: string | null
  }): Promise<Overview | null> {
    const { publicId, showRoster, search = null, teacherId = null, showFollowUp = false, badge = null, state = null } = input
    const now = systemClock.now()
    const today = input.today ?? toCalendarDate(now)
    const classroom = await db()
      .selectFrom("classrooms")
      .innerJoin("schools", "schools.id", "classrooms.school_id")
      .where("classrooms.public_id", "=", publicId)
      .select(["classrooms.id", "classrooms.level_id", "classrooms.series_id", "classrooms.school_id", "schools.sigle"])
      .executeTakeFirst()
    if (!classroom) return null

    const since = new Date(now.getTime() - ClassroomOverviewQuery.NEW_FOR)
    const materialIds = await ClassroomOverviewQuery.teacherMaterialIds(teacherId, classroom.school_id)
    const classroomId = classroom.id
    return {
      ...(showRoster ? await roster({ classroomId, search, since, today, badge, state, materialIds }) : NO_ROSTER),
      newStudentsCount: showRoster ? await newStudentsCount(classroomId, since) : null,
      sessionDays: teacherId === null ? null : await sessionDays(teacherId, classroomId),
      assignments: await assignments(classroomId, showFollowUp, materialIds),
      courses: await courses(classroom.level_id, classroom.series_id, materialIds),
      schoolSigle: classroom.sigle,
      noMaterial: materialIds?.length === 0,
    }
  }

  /**
   * ADR-0089 §4.2 : une session « fait seul » est terminée, standard (les remédiations restent hors du compte) et sans assignation ; son
   * jour est celui de started_at, dans les `days` derniers jours, today compris. DirectionHomeQuery et StudentFileQuery la reprennent.
   */
  static selfPractice(today: CalendarDate, { days = ClassroomOverviewQuery.SELF_PRACTICE_DAYS }: { days?: number } = {}) {
    return db()
      .selectFrom("exercise_sessions")
      .where("exercise_sessions.status", "=", "completed")
      .where("exercise_sessions.kind", "=", "standard")
      .where("exercise_sessions.classroom_assignment_id", "is", null)
      .where("exercise_sessions.started_at", ">=", startOfDay(addDays(today, -(days - 1))))
      .where("exercise_sessions.started_at", "<", startOfDay(addDays(today, 1)))
  }

  /** Ses matières dans l'établissement de la classe, dans l'ordre d'ajout (ADR-0103 §4.5) ; null pour l'équipe. */
  static async teacherMaterialIds(teacherId: number | null, schoolId: number): Promise<MaterialIds> {
    if (teacherId === null) return null
    const rows = await db()
      .selectFrom("teacher_school_materials")
      .where("teacher_id", "=", teacherId)
      .where("school_id", "=", schoolId)
      .orderBy("created_at")
      .orderBy("id")
      .select("material_id")
      .execute()
    return rows.map((row) => row.material_id)
  }
}

const classMembers = (classroomId: number) =>
  db()
    .selectFrom("classroom_students")
    .innerJoin("users", "users.id", "classroom_students.student_id")
    .where("classroom_students.classroom_id", "=", classroomId)
    .where("classroom_students.left_at", "is", null)
type Members = ReturnType<typeof classMembers>

/**
 * UDR enseignant §3.5 : le filtre de badge et la recherche se combinent. Le rang de chaque élève se lit pour toute la classe ; les
 * lectures par élève (dernière session, photo, « fait seul ») ne portent que sur les lignes rendues.
 */
async function roster(input: RosterInput): Promise<Roster> {
  const members = classMembers(input.classroomId)
  const { standings, totals } = await readStandings(input.classroomId, input.today, input.materialIds)
  const badgeFilter = BADGE_FILTERS.find((key) => key === input.badge) ?? null
  const stateFilter = badgeFilter === null && totals.assigned > 0 ? (STATE_FILTERS.find((key) => key === input.state) ?? null) : null
  const memberIds = (await members.select("classroom_students.student_id").execute()).map((row) => row.student_id)
  const upToDate = upToDateIds(memberIds, standings, totals)

  // « Awa Bamba » se trouve par « awa », « bamba » ou « awa bamba » (UDR-0054 §3.9).
  let scope = TextSearch.apply(members, input.search, { columns: ["concat_ws(' ', users.first_name, users.last_name)"] })
  if (badgeFilter) scope = badgeScope(scope, standings, badgeFilter)
  if (stateFilter === "late") scope = scope.where("classroom_students.student_id", "<>", allOf(upToDate))
  if (stateFilter === "up_to_date") scope = scope.where("classroom_students.student_id", "=", anyOf(upToDate))
  const students = await readStudents(scope, standings, totals, upToDate, input)
  return {
    students,
    studentsTotal: students.length,
    badgeFilter,
    stateFilter,
    notYetTotal: memberIds.filter((id) => !standings.get(id)?.badge).length,
    // UDR accueil-enseignant-actions §3.6 : « 38 en retard · 2 à jour », sans exercice assigné rien.
    lateTotal: totals.assigned === 0 ? null : memberIds.length - upToDate.length,
    upToDateTotal: totals.assigned === 0 ? null : upToDate.length,
  }
}

/** Les élèves de la classe sans retard : tous s'il n'y a aucun exercice échu, sinon ceux qui ont fait chaque exercice échu. */
const upToDateIds = (memberIds: number[], standings: Map<number, Standing>, totals: Totals): number[] =>
  totals.overdue === 0 ? memberIds : memberIds.filter((id) => standings.get(id)?.late === 0)

/** Un élève sans exercice fait n'a pas de rang : il est « Pas encore », comme celui sous la moyenne de Bronze. */
function badgeScope(scope: Members, standings: Map<number, Standing>, filter: BadgeFilter): Members {
  const holders = (keep: (badge: BadgeLevel) => boolean): number[] =>
    [...standings].filter(([, { badge }]) => badge !== null && keep(badge)).map(([id]) => id)
  if (filter === NO_BADGE) return scope.where("classroom_students.student_id", "<>", allOf(holders(() => true)))
  return scope.where("classroom_students.student_id", "=", anyOf(holders((badge) => badge === filter)))
}

/**
 * Le rang de chaque élève présent qui a fait au moins un exercice assigné actif (remédiation comprise, ADR-0079 §4.1) : la moyenne de
 * ses meilleurs scores, le badge de classe qu'elle donne, ses exercices faits et ceux échus qu'il n'a pas faits. Un élève sans exercice
 * fait n'a pas de rang (Totals.overdue lui tient lieu de retard). Un nombre fixe de requêtes, quel que soit l'effectif.
 */
async function readStandings(classroomId: number, today: CalendarDate, materialIds: MaterialIds) {
  const visible = await visibleAssignments(classroomId, materialIds)
    .select(["classroom_assignments.id", "classroom_assignments.due_on"])
    .execute()
  const overdue = visible.filter((row) => row.due_on !== null && row.due_on < today).map((row) => row.id)
  const assignmentIds = visible.map((row) => row.id)
  const bests = new Map<number, Map<number, number>>()
  for (const [assignmentId, rows] of await AssignmentScores.for({ classroomId, assignmentIds })) {
    for (const { studentId, best } of rows) {
      bests.set(studentId, (bests.get(studentId) ?? new Map()).set(assignmentId, best))
    }
  }
  // Les élèves qui détiennent une médaille gagnée par une session de ces assignations (ADR-0097 §4.5).
  const medals = await Medals.byAssignment({ assignmentIds })
  const holders = new Set([...medals.values()].flatMap((levels) => [...levels.keys()]))
  const standings = new Map([...bests].map(([id, scores]) => [id, standing(scores, overdue, holders.has(id))]))
  return { standings, totals: { assigned: visible.length, overdue: overdue.length } }
}

function standing(bests: Map<number, number>, overdue: number[], hasMedal: boolean): Standing {
  const scores = [...bests.values()]
  return {
    grade: RosterGrade.gradeFor(scores.reduce((sum, score) => sum + score, 0) / scores.length),
    done: scores.length,
    late: overdue.filter((id) => !bests.has(id)).length,
    badge: Grading.classBadgeFor({ scores, allPerfect: scores.every((score) => Grading.isPerfect(score)), hasMedal }),
  }
}

/** Les assignations actives de la classe ; pour un enseignant, celles de ses seules matières. */
function visibleAssignments(classroomId: number, materialIds: MaterialIds) {
  const scope = AssignmentFollowUpQuery.exerciseAssignments()
    .where("classroom_assignments.classroom_id", "=", classroomId)
    .where("classroom_assignments.status", "=", "active")
  return materialIds === null ? scope : scope.where("materials.id", "=", anyOf(materialIds))
}

/** En retard d'abord (UDR accueil-enseignant-actions §3.6), puis les nouveaux (UDR-0081 §3.7), puis le nom. */
async function readStudents(
  scope: Members,
  standings: Map<number, Standing>,
  totals: Totals,
  upToDate: number[],
  { since, today, materialIds }: RosterInput,
): Promise<StudentRow[]> {
  const lateFirst = totals.overdue === 0 ? scope : scope.orderBy(sql`CASE WHEN users.id = ${anyOf(upToDate)} THEN 1 ELSE 0 END`)
  const rows = await lateFirst
    .orderBy(ClassroomOverviewQuery.newcomersFirst(since), (order) => order.desc().nullsLast())
    .orderBy("users.last_name")
    .orderBy("users.first_name")
    .select(["users.id", "users.public_id", "users.first_name", "users.last_name", "users.contact"])
    .select(["classroom_students.joined_via", "classroom_students.joined_at"])
    .execute()
  const ids = rows.map((row) => row.id)
  const sessions = await lastSessions(ids, materialIds)
  const photos = await PhotoVersions.for({ userIds: ids })
  const practice = await practiceCounts(ids, today)

  return rows.map((row) => {
    const session = sessions.get(row.id)
    const rank = standings.get(row.id)
    return {
      publicId: row.public_id,
      displayName: `${row.first_name} ${row.last_name}`,
      contact: Contact.mask(row.contact),
      lastScorePercent: session?.score_percent ?? null,
      lastSessionPublicId: session?.public_id ?? null,
      photoVersion: photos.get(row.id) ?? null,
      joinedVia: row.joined_via,
      newcomer: row.joined_at > since,
      selfPracticeCount: practice.get(row.id) ?? 0,
      grade: rank?.grade ?? null,
      badge: rank?.badge ?? null,
      doneCount: rank?.done ?? 0,
      lateCount: rank ? rank.late : totals.overdue,
      assignedCount: totals.assigned,
    }
  })
}

async function practiceCounts(studentIds: number[], today: CalendarDate): Promise<Map<number, number>> {
  const rows = await ClassroomOverviewQuery.selfPractice(today)
    .where("exercise_sessions.student_id", "=", anyOf(studentIds))
    .groupBy("exercise_sessions.student_id")
    .select((eb) => ["exercise_sessions.student_id", eb.fn.countAll<number>().as("count")])
    .execute()
  return new Map(rows.map((row) => [row.student_id, row.count]))
}

async function newStudentsCount(classroomId: number, since: Date): Promise<number> {
  const { count } = await db()
    .selectFrom("classroom_students")
    .where("classroom_id", "=", classroomId)
    .where("left_at", "is", null)
    .where("joined_at", ">", since)
    .select((eb) => eb.fn.countAll<number>().as("count"))
    .executeTakeFirstOrThrow()
  return count
}

/** La dernière session terminée de chaque élève, en une requête ; pour un enseignant, parmi les exercices de ses seules matières. */
async function lastSessions(studentIds: number[], materialIds: MaterialIds) {
  const scope = db()
    .selectFrom("exercise_sessions")
    .where("exercise_sessions.student_id", "=", anyOf(studentIds))
    .where("exercise_sessions.status", "=", "completed")
  const visible =
    materialIds === null
      ? scope
      : scope.where(
          "exercise_sessions.exercise_id",
          "in",
          db()
            .selectFrom("exercises")
            .innerJoin("courses", "courses.id", "exercises.course_id")
            .where("courses.material_id", "=", anyOf(materialIds))
            .select("exercises.id"),
        )
  const rows = await visible
    .distinctOn("exercise_sessions.student_id")
    .orderBy("exercise_sessions.student_id")
    .orderBy("exercise_sessions.completed_at", "desc")
    .select(["exercise_sessions.student_id", "exercise_sessions.score_percent", "exercise_sessions.public_id"])
    .execute()
  return new Map(rows.map((row) => [row.student_id, row]))
}

async function sessionDays(teacherId: number, classroomId: number): Promise<number[]> {
  const rows = await db()
    .selectFrom("classroom_session_days")
    .where("teacher_id", "=", teacherId)
    .where("classroom_id", "=", classroomId)
    .where("weekday", "in", SessionDays.WEEKDAYS)
    .orderBy("weekday")
    .select("weekday")
    .execute()
  return rows.map((row) => row.weekday)
}

/** UDR-0062 §3.4 : par échéance croissante, sans échéance à la fin, puis du plus récent au plus ancien. */
async function assignments(classroomId: number, showFollowUp: boolean, materialIds: MaterialIds): Promise<AssignmentRow[]> {
  const rows = await visibleAssignments(classroomId, materialIds)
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
      "exercises.exercise_type as exerciseType",
      "materials.slug as materialSlug",
    ])
    .execute()
  const assignmentIds = rows.map((row) => row.id)
  // Comptes et résumés de toutes les assignations, en un nombre de requêtes constant (ADR-0079).
  const counts = showFollowUp ? await AssignmentFollowUpQuery.counts({ classroomId, assignmentIds }) : null
  const comprehension = showFollowUp ? await ComprehensionSummaryQuery.for({ classroomId, assignmentIds }) : null
  return rows.map(({ id, ...row }) => ({ ...row, counts: counts?.get(id) ?? null, comprehension: comprehension?.get(id) ?? null }))
}

/**
 * Le bloc « Cours » (UDR-0062 §3.4) : la règle d'AudienceFilter (niveau de la classe, série vide ou la sienne), réduite aux matières de
 * l'enseignant dans l'établissement de la classe, rangées dans son ordre ; null : toutes, par nom (l'équipe).
 */
async function courses(levelId: number, seriesId: number | null, materialIds: MaterialIds): Promise<ClassroomOverviewQueryCourseRow[]> {
  const scope = db()
    .selectFrom("courses")
    .innerJoin("levels", "levels.id", "courses.level_id")
    .innerJoin("materials", "materials.id", "courses.material_id")
    .leftJoin("series", "series.id", "courses.series_id")
    .where("courses.status", "=", "published")
    .where("courses.level_id", "=", levelId)
    .where(sql<boolean>`(courses.series_id IS NULL OR courses.series_id = ${seriesId})`)
  const rows = await (materialIds === null ? scope : scope.where("courses.material_id", "=", anyOf(materialIds)))
    .orderBy("materials.name")
    .orderBy("courses.name")
    .orderBy("courses.id")
    .select([
      "courses.id",
      "courses.slug",
      "courses.name",
      "courses.subtitle",
      "levels.name as levelName",
      "series.name as seriesName",
      "materials.name as materialName",
      "materials.category as materialCategory",
      "materials.slug as materialSlug",
      "materials.id as materialId",
    ])
    .execute()
  if (materialIds) rows.sort((a, b) => materialIds.indexOf(a.materialId) - materialIds.indexOf(b.materialId))
  const essentials = await db()
    .selectFrom("essentials")
    .where("course_id", "=", anyOf(rows.map((row) => row.id)))
    .where("status", "=", "published")
    .groupBy("course_id")
    .select((eb) => ["course_id", eb.fn.countAll<number>().as("count")])
    .execute()
  const counts = new Map(essentials.map((row) => [row.course_id, row.count]))
  return rows.map(({ id, materialId: _, ...row }) => ({ ...row, essentialsCount: counts.get(id) ?? 0 }))
}
