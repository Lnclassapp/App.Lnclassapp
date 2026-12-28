import { db, sql } from "@lnclass/db"
import { SchoolYear } from "@lnclass/domain/classroom/entities/school-year"
import { addDays, type CalendarDate, startOfDay } from "@lnclass/domain/shared/calendar-date"
import { systemClock } from "@lnclass/domain/shared/clock"

const CHANNELS = ["standard", "colleague", "direction", "team", "code"] as const
const STAGES = ["prospect", "demo_done", "subscribed", "lost"] as const
const STEP_NAMES = ["e1", "blocked", "e2", "e3", "e4", "e5", "e6"] as const
const INTERACTION_DAYS = 30
const ADOPTED_MIN_STUDENTS = 5

export type Steps = Record<(typeof STEP_NAMES)[number], number>
export type CrmRow = {
  stage: (typeof STAGES)[number]
  schools: number
  withInteraction: number
  withTeacher: number
  withOpenClass: number
  withPopulatedClass: number
}
/** Une voie d'arrivée => nombre d'élèves ; une voie sans élève est absente. */
type ChannelCounts = Record<string, number>

type TeacherGroup = Steps & { joinedVia: string; month: string; emptyWithAssignment: number; emptyWithoutAssignment: number }
type StudentPart = { part: "students" | "median"; ticked: "true" | "false" | null; channel: string | null; value: number | null }
type Fields = {
  total: Steps
  byChannel: Record<(typeof CHANNELS)[number], Steps>
  byMonth: Record<string, Steps>
  emptyWithAssignment: number
  emptyWithoutAssignment: number
  students: { with_teacher: ChannelCounts; without_teacher: ChannelCounts }
  medianStudents: number | null
  crmStages: CrmRow[]
  crmInteractions30d: number
}

export class ClassAdoptionQueryRow {
  readonly total: Steps
  readonly byChannel: Fields["byChannel"]
  readonly byMonth: Record<string, Steps>
  readonly emptyWithAssignment: number
  readonly emptyWithoutAssignment: number
  readonly students: Fields["students"]
  readonly medianStudents: number | null
  readonly crmStages: CrmRow[]
  readonly crmInteractions30d: number

  constructor(fields: Fields) {
    this.total = fields.total
    this.byChannel = fields.byChannel
    this.byMonth = fields.byMonth
    this.emptyWithAssignment = fields.emptyWithAssignment
    this.emptyWithoutAssignment = fields.emptyWithoutAssignment
    this.students = fields.students
    this.medianStudents = fields.medianStudents
    this.crmStages = fields.crmStages
    this.crmInteractions30d = fields.crmInteractions30d
  }

  /** Les compteurs que lit AdoptionVerdict. */
  get verdictCounters() {
    return {
      ...this.total,
      emptyWithAssignment: this.emptyWithAssignment,
      emptyWithoutAssignment: this.emptyWithoutAssignment,
      medianStudentsPerPopulatedClass: this.medianStudents,
      crmSchoolsWithInteraction: this.crmStages.reduce((sum, row) => sum + row.withInteraction, 0),
    }
  }
}

/** L'entonnoir enseignant E1 à E6, les élèves avec ou sans enseignant et les écoles du CRM : des comptes, en lecture seule. */
export class ClassAdoptionQuery {
  static readonly CHANNELS = CHANNELS
  static readonly STUDENT_CHANNELS = ["standard", "link", "code"] as const
  static readonly STAGES = STAGES
  static readonly ADOPTED_MIN_STUDENTS = ADOPTED_MIN_STUDENTS
  static readonly INTERACTION_DAYS = INTERACTION_DAYS

  async call({ today }: { today: CalendarDate }): Promise<ClassAdoptionQueryRow> {
    const year = SchoolYear.current(today)
    const teachers = await readTeachers(year)
    const students = await readStudents(year)
    const schools = await readSchools(year)
    const since = startOfDay(addDays(today, -INTERACTION_DAYS))
    const { rows } = await sql<{ count: number }>`
      SELECT COUNT(*) AS count FROM crm_interactions WHERE occurred_at >= ${since} AND occurred_at <= ${systemClock.now()}`.execute(db())
    return new ClassAdoptionQueryRow({
      total: sumSteps(teachers),
      byChannel: {
        standard: ofChannel(teachers, "standard"),
        colleague: ofChannel(teachers, "colleague"),
        direction: ofChannel(teachers, "direction"),
        team: ofChannel(teachers, "team"),
        code: ofChannel(teachers, "code"),
      },
      byMonth: Object.fromEntries([...Map.groupBy(teachers, (row) => row.month)].map(([month, group]) => [month, sumSteps(group)])),
      emptyWithAssignment: teachers.reduce((sum, row) => sum + row.emptyWithAssignment, 0),
      emptyWithoutAssignment: teachers.reduce((sum, row) => sum + row.emptyWithoutAssignment, 0),
      students: { with_teacher: channelCounts(students, "true"), without_teacher: channelCounts(students, "false") },
      medianStudents: students.find((row) => row.part === "median")?.value ?? null,
      crmStages: STAGES.map((stage) => schools.find((row) => row.stage === stage) ?? noSchool(stage)),
      crmInteractions30d: rows[0]?.count ?? 0,
    })
  }
}

const sumSteps = (group: readonly Steps[]): Steps => {
  const total: Steps = { e1: 0, blocked: 0, e2: 0, e3: 0, e4: 0, e5: 0, e6: 0 }
  for (const row of group) for (const name of STEP_NAMES) total[name] += row[name]
  return total
}

const ofChannel = (teachers: readonly TeacherGroup[], channel: (typeof CHANNELS)[number]): Steps =>
  sumSteps(teachers.filter((row) => row.joinedVia === channel))

const channelCounts = (rows: readonly StudentPart[], ticked: "true" | "false"): ChannelCounts =>
  Object.fromEntries(rows.filter((row) => row.part === "students" && row.ticked === ticked).map((row) => [row.channel, row.value ?? 0]))

const noSchool = (stage: CrmRow["stage"]): CrmRow => ({
  stage,
  schools: 0,
  withInteraction: 0,
  withTeacher: 0,
  withOpenClass: 0,
  withPopulatedClass: 0,
})

// Les CTE se lisent de haut en bas : enseignants (E1), classes ouvertes de l'année, élèves en cours, effectif par classe, classes cochées.
// Une ligne par enseignant avec ses étages, regroupée par voie et par mois d'inscription.
async function readTeachers(year: string): Promise<TeacherGroup[]> {
  // Le début de l'année scolaire n'est pas exposé par SchoolYear : 1er septembre de la première année du libellé « AAAA-AAAA ».
  const yearStart = startOfDay(`${year.slice(0, 4)}-${String(SchoolYear.START_MONTH).padStart(2, "0")}-01`)
  const { rows } = await sql<TeacherGroup>`
    WITH teachers AS (
      SELECT u.id, u.created_at, tp.joined_via, ts.school_id
        FROM users u
        JOIN teacher_profiles tp ON tp.user_id = u.id
        JOIN teacher_schools ts ON ts.teacher_id = u.id AND ts."primary"
       WHERE u.role = 'teacher' AND u.anonymized_at IS NULL),
    open_classes AS (SELECT id, school_id FROM classrooms WHERE status = 'active' AND school_year = ${year}),
    class_stats AS (
      SELECT oc.id AS classroom_id,
             COUNT(cs.student_id) AS students,
             COUNT(cs.student_id) FILTER (WHERE EXISTS (SELECT 1 FROM exercise_sessions es
                                                         WHERE es.student_id = cs.student_id AND es.started_at >= ${yearStart})) AS working
        FROM open_classes oc
        LEFT JOIN classroom_students cs ON cs.classroom_id = oc.id AND cs."primary" AND cs.left_at IS NULL
             AND EXISTS (SELECT 1 FROM users s WHERE s.id = cs.student_id AND s.anonymized_at IS NULL)
       GROUP BY oc.id),
    ticked AS (
      SELECT tc.teacher_id, tc.classroom_id, st.students, st.working
        FROM teacher_classrooms tc JOIN class_stats st ON st.classroom_id = tc.classroom_id),
    flags AS (
      SELECT t.joined_via, to_char(t.created_at, 'YYYY-MM') AS month,
             EXISTS (SELECT 1 FROM open_classes oc WHERE oc.school_id = t.school_id)
               OR EXISTS (SELECT 1 FROM ticked k WHERE k.teacher_id = t.id) AS e2,
             EXISTS (SELECT 1 FROM ticked k WHERE k.teacher_id = t.id) AS e3,
             EXISTS (SELECT 1 FROM ticked k WHERE k.teacher_id = t.id AND k.students >= 1) AS e4,
             EXISTS (SELECT 1 FROM classroom_assignments a WHERE a.assigned_by_id = t.id) AS e5,
             EXISTS (SELECT 1 FROM ticked k WHERE k.teacher_id = t.id AND k.working >= ${ADOPTED_MIN_STUDENTS}) AS e6,
             EXISTS (SELECT 1 FROM ticked k JOIN classroom_assignments a ON a.classroom_id = k.classroom_id AND a.assigned_by_id = t.id
                      WHERE k.teacher_id = t.id) AS gave
        FROM teachers t)
    SELECT joined_via AS "joinedVia", month,
           COUNT(*) AS e1,
           COUNT(*) FILTER (WHERE NOT e2) AS blocked,
           COUNT(*) FILTER (WHERE e2) AS e2,
           COUNT(*) FILTER (WHERE e3) AS e3,
           COUNT(*) FILTER (WHERE e4) AS e4,
           COUNT(*) FILTER (WHERE e5) AS e5,
           COUNT(*) FILTER (WHERE e6) AS e6,
           COUNT(*) FILTER (WHERE e3 AND NOT e4 AND gave) AS "emptyWithAssignment",
           COUNT(*) FILTER (WHERE e3 AND NOT e4 AND NOT gave) AS "emptyWithoutAssignment"
      FROM flags GROUP BY joined_via, month ORDER BY month, joined_via`.execute(db())
  return rows
}

// Élèves en cours des classes ouvertes, selon que la classe est cochée par un enseignant (non anonymisé) ou non, puis la médiane d'élèves
// par classe cochée et peuplée.
async function readStudents(year: string): Promise<StudentPart[]> {
  const { rows } = await sql<StudentPart>`
    WITH open_classes AS (SELECT id FROM classrooms WHERE status = 'active' AND school_year = ${year}),
    roster AS (
      SELECT cs.classroom_id, cs.joined_via
        FROM classroom_students cs JOIN open_classes oc ON oc.id = cs.classroom_id JOIN users s ON s.id = cs.student_id
       WHERE cs."primary" AND cs.left_at IS NULL AND s.anonymized_at IS NULL),
    with_teacher AS (
      SELECT DISTINCT tc.classroom_id FROM teacher_classrooms tc JOIN users t ON t.id = tc.teacher_id
       WHERE t.role = 'teacher' AND t.anonymized_at IS NULL)
    SELECT 'students' AS part, (r.classroom_id IN (SELECT classroom_id FROM with_teacher))::text AS ticked, r.joined_via AS channel,
           COUNT(*)::float AS value
      FROM roster r GROUP BY ticked, channel
    UNION ALL
    SELECT 'median', NULL, NULL, percentile_cont(0.5) WITHIN GROUP (ORDER BY n)
      FROM (SELECT classroom_id, COUNT(*) AS n FROM roster
             WHERE classroom_id IN (SELECT classroom_id FROM with_teacher) GROUP BY classroom_id) populated`.execute(db())
  return rows
}

// Établissements non inactifs (brouillons compris) par étape saisie (prospect sans ligne CRM), croisées avec l'usage réel.
async function readSchools(year: string): Promise<CrmRow[]> {
  const { rows } = await sql<CrmRow>`
    SELECT COALESCE(a.stage, 'prospect') AS stage,
           COUNT(*) AS schools,
           COUNT(*) FILTER (WHERE EXISTS (SELECT 1 FROM crm_interactions i WHERE i.school_id = s.id)) AS "withInteraction",
           COUNT(*) FILTER (WHERE EXISTS (SELECT 1 FROM teacher_schools ts JOIN users u ON u.id = ts.teacher_id
                                           WHERE ts.school_id = s.id AND ts."primary" AND u.anonymized_at IS NULL)) AS "withTeacher",
           COUNT(*) FILTER (WHERE EXISTS (SELECT 1 FROM classrooms c
                                           WHERE c.school_id = s.id AND c.status = 'active' AND c.school_year = ${year})) AS "withOpenClass",
           COUNT(*) FILTER (WHERE EXISTS (SELECT 1 FROM classrooms c JOIN classroom_students cs ON cs.classroom_id = c.id
                                            JOIN users st ON st.id = cs.student_id
                                           WHERE c.school_id = s.id AND c.status = 'active' AND c.school_year = ${year}
                                             AND cs."primary" AND cs.left_at IS NULL AND st.anonymized_at IS NULL)) AS "withPopulatedClass"
      FROM schools s LEFT JOIN crm_accounts a ON a.school_id = s.id
     WHERE s.status <> 'inactive' GROUP BY 1`.execute(db())
  return rows
}
