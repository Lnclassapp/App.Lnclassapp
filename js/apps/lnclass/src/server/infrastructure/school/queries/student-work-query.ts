import { db, sql } from "@lnclass/db"
import { Grading } from "@lnclass/domain/assessment/entities/grading"
import { systemClock } from "@lnclass/domain/shared/clock"
import { type MedalCounts, Medals } from "#server/infrastructure/assessment/queries/medals.ts"
import { ClassroomOverviewQuery } from "#server/infrastructure/classroom/queries/classroom-overview-query.ts"
import { anyId, countAll, countsBy, currentSchoolYear, sumOf } from "./sql.ts"

/**
 * submissionRate : null → « — » ; medals : gagnées par exercice, vide sans médaille, jamais une moyenne, null si elles ne sont pas lues ;
 * submittedCount : devoirs rendus (élève, devoir) distincts, la somme qui fait le taux d'un niveau (UDR-0074 §3.2). teachersCount :
 * enseignants rattachés à la classe (la confirmation d'archivage, UDR-0083) ; archivedAt : null pour une classe active.
 */
export type StudentWorkClassroomRow = {
  publicId: string
  name: string
  levelName: string
  levelSlug: string
  studentsCount: number
  assignmentsCount: number
  submittedCount: number
  submissionRate: number | null
  medals: MedalCounts | null
  teachersCount: number
  archivedAt: Date | null
  isArchived: boolean
}
export type StudentWorkStudentRow = { displayName: string; submittedCount: number; medals: MedalCounts }
/** studentsCount : élèves présents distincts de l'établissement ; un élève de deux classes compte une fois (UDR-0074). */
export type StudentWorkOverview = {
  schoolName: string | null
  schoolYear: string
  studentsCount: number
  classrooms: StudentWorkClassroomRow[]
}
/**
 * Une ligne de la page d'une classe : le travail de l'élève (work), et ce qui sert à la gérer (UDR-0081 §3.7) : son public_id pour le
 * retrait, sa voie d'arrivée, nouveau ou non (ADR-0085 §4.4).
 */
export type StudentWorkMember = {
  publicId: string
  joinedVia: string
  newcomer: boolean
  displayName: string
  work: StudentWorkStudentRow
}
/** Ce que le bloc « Lien de la classe » lit (UDR-0081 §3.6). */
export type StudentWorkLink = { publicId: string; name: string; linkToken: string; joinCode: string }
/** members : les nouveaux d'abord, puis par nom. */
export type StudentWorkDetail = {
  classroom: StudentWorkClassroomRow
  link: StudentWorkLink
  members: StudentWorkMember[]
  newStudentsCount: number
}
/**
 * studentsCount, teachersCount : élèves présents et enseignants distincts des seules classes actives du niveau. classrooms : les
 * actives, puis les archivées visibles ; olderArchivesCount : les archivées depuis plus de 7 jours, que « Afficher les archives » montre.
 */
export type StudentWorkLevelOverview = {
  levelName: string
  levelSlug: string
  studentsCount: number
  teachersCount: number
  olderArchivesCount: number
  classrooms: StudentWorkClassroomRow[]
  activeClassrooms: StudentWorkClassroomRow[]
}

type ClassroomIdentity = { id: number; publicId: string; name: string; levelName: string; levelSlug: string }
type Counts = ReadonlyMap<number | null, number>

/** ADR-0088 : une classe archivée reste sur la page de son niveau 7 jours après archived_at. */
const ARCHIVE_VISIBLE_MS = 7 * 86_400_000
const CLASSROOM_COLUMNS = [
  "classrooms.id",
  "classrooms.public_id as publicId",
  "classrooms.name",
  "levels.name as levelName",
  "levels.slug as levelSlug",
] as const

/** « Travail des élèves » de la direction : les classes, un niveau, une classe. */
export class StudentWorkQuery {
  /** medals false : l'accueil ne lit que les rendus (budget de l'ADR-0067) ; les médailles restent null. */
  async classrooms(input: { schoolId: number; schoolYear?: string; medals?: boolean }): Promise<StudentWorkOverview> {
    const { schoolId, schoolYear = currentSchoolYear(), medals = true } = input
    const rows = await activeClassrooms(schoolId, schoolYear)
      .orderBy("levels.position")
      .orderBy("classrooms.name")
      .select(CLASSROOM_COLUMNS)
      .execute()
    const { studentsCount, classrooms } = await classroomRows(rows, { medals })
    const school = await db().selectFrom("schools").where("id", "=", schoolId).select("name").executeTakeFirst()
    return { schoolName: school?.name ?? null, schoolYear, studentsCount, classrooms }
  }

  /**
   * La page d'un niveau (UDR-0074 §3.8) : ses classes actives de l'année, par nom, puis ses archivées visibles (récentes, ou toutes avec
   * archives), sans jamais les compter dans les totaux. null pour un slug inconnu ou un niveau sans aucune classe de l'établissement
   * cette année.
   */
  async level(input: {
    schoolId: number
    slug: string
    archives?: boolean
    now?: Date
    schoolYear?: string
  }): Promise<StudentWorkLevelOverview | null> {
    const { schoolId, slug, archives = false, now = systemClock.now(), schoolYear = currentSchoolYear() } = input
    const rows = await db()
      .selectFrom("classrooms")
      .innerJoin("levels", "levels.id", "classrooms.level_id")
      .where("classrooms.school_id", "=", schoolId)
      .where("classrooms.school_year", "=", schoolYear)
      .where("levels.slug", "=", slug)
      .orderBy(sql`classrooms.status = 'archived'`)
      .orderBy("classrooms.name")
      .select([...CLASSROOM_COLUMNS, "classrooms.archived_at as archivedAt"])
      .execute()
    const [first] = rows
    if (!first) return null

    const visibleSince = now.getTime() - ARCHIVE_VISIBLE_MS
    const active = rows.filter(({ archivedAt }) => archivedAt === null)
    const archived = rows.filter(({ archivedAt }) => archivedAt !== null)
    const recent = archived.filter(({ archivedAt }) => archivedAt !== null && archivedAt.getTime() > visibleSince)
    const { studentsCount, teachersCount, classrooms } = await classroomRows(active)
    return {
      levelName: first.levelName,
      levelSlug: first.levelSlug,
      studentsCount,
      teachersCount,
      olderArchivesCount: archived.length - recent.length,
      classrooms: [...classrooms, ...(await archivedRows(archives ? archived : recent))],
      activeClassrooms: classrooms,
    }
  }

  /** null pour une classe inconnue, archivée, d'une autre année ou d'un autre établissement. */
  async classroom(input: { schoolId: number; publicId: string; schoolYear?: string }): Promise<StudentWorkDetail | null> {
    const { schoolId, publicId, schoolYear = currentSchoolYear() } = input
    const row = await activeClassrooms(schoolId, schoolYear)
      .where("classrooms.public_id", "=", publicId)
      .select([...CLASSROOM_COLUMNS, "classrooms.link_token as linkToken", "classrooms.join_code as joinCode"])
      .executeTakeFirst()
    if (!row) return null

    // UDR-0081 §3.7 : les nouveaux d'abord, du plus récent au plus ancien, puis les autres par nom (la page de l'enseignant).
    const since = new Date(systemClock.now().getTime() - ClassroomOverviewQuery.NEW_FOR)
    const students = await presentStudents([row.id])
      .orderBy(ClassroomOverviewQuery.newcomersFirst(since), (order) => order.desc().nullsLast())
      .orderBy("users.last_name")
      .orderBy("users.first_name")
      .orderBy("users.id")
      .select(["users.id", "users.public_id", "users.first_name", "users.last_name"])
      .select(["classroom_students.joined_via", "classroom_students.joined_at"])
      .execute()
    const assignments = await assignmentCounts([row.id])
    const submitted = await submittedBy("classroom_students.student_id", [row.id])
    const medals = (await Medals.byClassroom({ classroomIds: [row.id] })).get(row.id) ?? new Map<number, MedalCounts>()
    const teachers = await teacherCounts([row.id])
    // ADR-0085 §4.4 : « nouveau » pendant ClassroomOverviewQuery.NEW_FOR.
    const members = students.map((student) => {
      const displayName = `${student.first_name} ${student.last_name}`
      const work = { displayName, submittedCount: submitted.get(student.id) ?? 0, medals: sumMedals([medals.get(student.id) ?? {}]) }
      return { publicId: student.public_id, joinedVia: student.joined_via, newcomer: student.joined_at > since, displayName, work }
    })
    return {
      classroom: classroomRow(row, {
        studentsCount: students.length,
        assignmentsCount: assignments.get(row.id) ?? 0,
        submittedCount: sumOf([...submitted.values()]),
        medals: sumMedals([...medals.values()]),
        teachersCount: teachers.get(row.id) ?? 0,
      }),
      link: { publicId: row.publicId, name: row.name, linkToken: row.linkToken, joinCode: row.joinCode },
      members,
      newStudentsCount: members.filter(({ newcomer }) => newcomer).length,
    }
  }
}

/** Les médailles de plusieurs élèves, additionnées par palier, dans l'ordre des paliers ; un palier vide est absent. */
export function sumMedals(counts: readonly MedalCounts[]): MedalCounts {
  const totals = Grading.BADGE_ORDER.map((level) => [level, sumOf(counts.map((own) => own[level] ?? 0))] as const)
  return Object.fromEntries(totals.filter(([, total]) => total > 0))
}

/** Les lignes de classes et le nombre d'élèves et d'enseignants distincts de ces classes, en un nombre fixe de requêtes. */
async function classroomRows(rows: readonly ClassroomIdentity[], { medals = true }: { medals?: boolean } = {}) {
  const ids = rows.map(({ id }) => id)
  const students = await presentCounts(ids)
  const assignments = await assignmentCounts(ids)
  const submitted = await submittedBy("classroom_students.classroom_id", ids)
  const teachers = await teacherCounts(ids)
  const won = medals ? await Medals.byClassroom({ classroomIds: ids }) : null
  return {
    studentsCount: students.get(null) ?? 0,
    teachersCount: teachers.get(null) ?? 0,
    classrooms: rows.map((row) =>
      classroomRow(row, {
        studentsCount: students.get(row.id) ?? 0,
        assignmentsCount: assignments.get(row.id) ?? 0,
        submittedCount: submitted.get(row.id) ?? 0,
        medals: won && sumMedals([...(won.get(row.id)?.values() ?? [])]),
        teachersCount: teachers.get(row.id) ?? 0,
      }),
    ),
  }
}

/**
 * Les classes archivées affichées : leur seul effectif et leurs enseignants, pour la confirmation de restauration et la carte grisée ;
 * ni devoirs ni taux (la classe archivée n'a pas de page, UDR-0083).
 */
async function archivedRows(rows: readonly (ClassroomIdentity & { archivedAt: Date | null })[]): Promise<StudentWorkClassroomRow[]> {
  if (rows.length === 0) return []
  const ids = rows.map(({ id }) => id)
  const students = await presentCounts(ids)
  const teachers = await teacherCounts(ids)
  return rows.map((row) =>
    classroomRow(row, {
      studentsCount: students.get(row.id) ?? 0,
      assignmentsCount: 0,
      submittedCount: 0,
      medals: null,
      teachersCount: teachers.get(row.id) ?? 0,
      archivedAt: row.archivedAt,
    }),
  )
}

type Figures = Pick<StudentWorkClassroomRow, "studentsCount" | "assignmentsCount" | "submittedCount" | "medals" | "teachersCount">

function classroomRow(
  row: ClassroomIdentity,
  { archivedAt = null, ...figures }: Figures & { archivedAt?: Date | null },
): StudentWorkClassroomRow {
  const { publicId, name, levelName, levelSlug } = row
  const given = figures.studentsCount * figures.assignmentsCount
  return {
    publicId,
    name,
    levelName,
    levelSlug,
    ...figures,
    submissionRate: given === 0 ? null : Math.round((figures.submittedCount * 100) / given),
    archivedAt,
    isArchived: archivedAt !== null,
  }
}

const activeClassrooms = (schoolId: number, schoolYear: string) =>
  db()
    .selectFrom("classrooms")
    .innerJoin("levels", "levels.id", "classrooms.level_id")
    .where("classrooms.school_id", "=", schoolId)
    .where("classrooms.school_year", "=", schoolYear)
    .where("classrooms.status", "=", "active")

/** Un élève présent : adhésion non quittée, compte non anonymisé (ADR-0065 §4). */
const presentStudents = (classroomIds: readonly number[]) =>
  db()
    .selectFrom("classroom_students")
    .innerJoin("users", "users.id", "classroom_students.student_id")
    .where("classroom_students.classroom_id", "=", anyId(classroomIds))
    .where("classroom_students.left_at", "is", null)
    .where("users.anonymized_at", "is", null)

/** { classe => enseignants, null => enseignants distincts de toutes ces classes }, comme presentCounts. */
async function teacherCounts(classroomIds: readonly number[]): Promise<Counts> {
  return countsBy(
    await db()
      .selectFrom("teacher_classrooms")
      .where("classroom_id", "=", anyId(classroomIds))
      .groupBy(sql`GROUPING SETS ((classroom_id), ())`)
      .select([sql<number | null>`classroom_id`.as("key"), sql<number>`COUNT(DISTINCT teacher_id)`.as("count")])
      .execute(),
  )
}

/**
 * { classe => élèves présents, null => élèves présents distincts de toutes ces classes } en une lecture : la ligne du groupe vide (`()`)
 * compte chaque élève une fois, même présent dans deux classes (budget ADR-0067).
 */
async function presentCounts(classroomIds: readonly number[]): Promise<Counts> {
  return countsBy(
    await presentStudents(classroomIds)
      .groupBy(sql`GROUPING SETS ((classroom_students.classroom_id), ())`)
      .select([sql<number | null>`classroom_students.classroom_id`.as("key"), sql<number>`COUNT(DISTINCT users.id)`.as("count")])
      .execute(),
  )
}

async function assignmentCounts(classroomIds: readonly number[]): Promise<Counts> {
  return countsBy(
    await db()
      .selectFrom("classroom_assignments")
      .where("classroom_id", "=", anyId(classroomIds))
      .groupBy("classroom_id")
      .select(["classroom_id as key", countAll])
      .execute(),
  )
}

/**
 * { clé => devoirs rendus distincts }. Un devoir rendu : au moins une session terminée, rattachée à un devoir de la classe, quel que
 * soit son kind : une remédiation sur l'exercice assigné, c'est l'avoir fait (ADR-0072 §4.4). Une session compte si son élève est
 * présent dans la classe du devoir : on agrège par (classe, élève) avant la jointure aux adhésions présentes (ADR-0067).
 */
async function submittedBy(
  key: "classroom_students.classroom_id" | "classroom_students.student_id",
  classroomIds: readonly number[],
): Promise<Counts> {
  const handed = db()
    .selectFrom("classroom_assignments")
    .innerJoin("exercise_sessions", (join) =>
      join
        .onRef("exercise_sessions.classroom_assignment_id", "=", "classroom_assignments.id")
        .on("exercise_sessions.status", "=", "completed"),
    )
    .where("classroom_assignments.classroom_id", "=", anyId(classroomIds))
    .groupBy(["classroom_assignments.classroom_id", "exercise_sessions.student_id"])
    .select(["classroom_assignments.classroom_id", "exercise_sessions.student_id"])
    .select(sql<number>`COUNT(DISTINCT exercise_sessions.classroom_assignment_id)`.as("submitted"))
  return countsBy(
    await presentStudents(classroomIds)
      .innerJoin(handed.as("handed"), (join) =>
        join
          .onRef("handed.classroom_id", "=", "classroom_students.classroom_id")
          .onRef("handed.student_id", "=", "classroom_students.student_id"),
      )
      .groupBy(key)
      .select([`${key} as key`, sql<number>`SUM(handed.submitted)::bigint`.as("count")])
      .execute(),
  )
}
