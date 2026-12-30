import { type DB, db, sql } from "@lnclass/db"
import { type BadgeLevel, Grading } from "@lnclass/domain/assessment/entities/grading"
import { SchoolYear } from "@lnclass/domain/classroom/entities/school-year"
import { Contact } from "@lnclass/domain/identity/entities/contact"
import type { ReportingPeriod } from "@lnclass/domain/school/entities/reporting-period"
import { type CalendarDate, startOfDay, toCalendarDate } from "@lnclass/domain/shared/calendar-date"
import { systemClock } from "@lnclass/domain/shared/clock"
import { isBlank } from "@lnclass/domain/shared/natural-key"
import type { SelectQueryBuilder } from "kysely"
import { type Cache, databaseCache } from "#server/infrastructure/shared/cache.ts"
import { activeCount, type DrenaSchoolRow, DrenaSchoolsQuery } from "./drena-schools-query.ts"
import { anyId, countAll, countsBy, sumOf } from "./sql.ts"

export type TeamDashboardFilter = { publicId: string; name: string }
/** team : null sous un filtre DRENA, l'équipe n'ayant pas de territoire. */
export type TeamDashboardAccounts = { students: number; teachers: number; team: number | null }
/**
 * ADR-0082 §4.4 : comptes ouverts depuis l'icône de l'app installée (navigateur ou Android) pendant la période, par rôle ;
 * androidStudents, androidTeachers : ceux d'entre eux qui l'ont ouverte depuis l'app Android (ADR-0084 §4.6, ADR-0086 §4.6).
 */
export type AppOpeners = { students: number; teachers: number; androidStudents: number; androidTeachers: number }
export type SchoolCoverage = { active: number; withClassroom: number; withTeacher: number; withStudent: number }
export type LevelShare = { slug: string; name: string; studentsCount: number; percent: number }
export type TeamDashboardDrenaRow = {
  publicId: string
  name: string
  schoolsCount: number
  classroomsCount: number
  teachersCount: number
  studentsCount: number
  activeStudentsCount: number
}
/** contact : toujours masqué ; le numéro complet ne quitte pas cette lecture. */
export type SignupRow = {
  publicId: string
  displayName: string
  role: string
  schoolName: string | null
  contact: string | null
  createdAt: Date
}
/** schoolRows : sous un filtre DRENA, les lignes de tous ses établissements, lues avec les chiffres ; null en vue nationale. */
type Figures = {
  accounts: TeamDashboardAccounts
  signupsCount: number
  activeStudentsCount: number
  completedSessionsCount: number
  medals: Record<BadgeLevel, number>
  assignmentsCount: number
  appOpeners: AppOpeners
  schools: SchoolCoverage
  classroomsCount: number
  levels: LevelShare[]
  placedStudentsCount: number
  unplacedStudentsCount: number | null
  drenas: TeamDashboardDrenaRow[]
  schoolRows: DrenaSchoolRow[] | null
}
export type TeamDashboardQueryRow = Figures & {
  period: ReportingPeriod
  schoolYear: string
  drena: TeamDashboardFilter | null
  recentSignups: SignupRow[]
}

type Drena = TeamDashboardFilter & { id: number }
type Scope = { year: string; since: Date; drena: Drena | null }
type Territory = Pick<Scope, "year" | "drena">
/** Élèves placés d'un couple (niveau, DRENA), et combien sont actifs dans la période. */
type Placed = { levelId: number; drenaId: number; students: number; active: number }

const RECENT = 10
/**
 * ADR-0062, amendement du 2026-09-29 : les chiffres de l'année scolaire sont gardés 5 minutes ; 7 et 30 jours restent lus en direct.
 * Changer une définition ou la forme des chiffres, c'est changer CACHE_VERSION.
 */
const CACHED_PERIODS: readonly string[] = ["year"]
const CACHE_TTL_MS = 5 * 60_000
const CACHE_VERSION = 7

/** Le tableau de bord de l'équipe, national ou sous une DRENA. */
export class TeamDashboardQuery {
  static readonly CACHE_TTL_MS = CACHE_TTL_MS
  static readonly CACHE_VERSION = CACHE_VERSION
  readonly #cache: Cache

  constructor({ cache = databaseCache }: { cache?: Cache } = {}) {
    this.#cache = cache
  }

  /** Une DRENA inconnue donne la vue nationale. */
  async call(input: { period: ReportingPeriod; drenaPublicId?: string | null; today?: CalendarDate }): Promise<TeamDashboardQueryRow> {
    const { period, drenaPublicId = null, today = toCalendarDate(systemClock.now()) } = input
    const year = SchoolYear.current(today)
    const drena = await findDrena(drenaPublicId)
    const scope = { year, since: startOfDay(period.since), drena }
    // Une entrée par année scolaire, début de période et DRENA résolue : aucune valeur venue telle quelle de l'URL, aucune donnée d'acteur.
    const key = ["team_dashboard", `v${CACHE_VERSION}`, period.key, year, period.since, drena?.publicId ?? "national"]
    const values = CACHED_PERIODS.includes(period.key)
      ? await this.#cache.fetch(key, { expiresInMs: CACHE_TTL_MS }, () => figures(scope))
      : await figures(scope)
    return {
      ...values,
      period,
      schoolYear: year,
      drena: drena && { publicId: drena.publicId, name: drena.name },
      // Jamais gardés : ce sont des comptes (noms), et ils doivent apparaître tout de suite.
      recentSignups: await recentSignups(scope),
    }
  }
}

/** Des agrégats, sans aucune donnée personnelle. Sous un filtre, les établissements de la DRENA sont lus au même instant (UDR-0068). */
async function figures(scope: Scope): Promise<Figures> {
  const { year, since, drena } = scope
  const placed = await placedStudents(scope)
  const placedCount = sumOf(placed.map(({ students }) => students))
  const accounts = await accountsByRole(scope, placedCount)
  return {
    accounts,
    completedSessionsCount: await countOf(
      sessions(scope).where("exercise_sessions.status", "=", "completed").where("exercise_sessions.completed_at", ">=", since),
    ),
    signupsCount: await countOf(territorialUsers(scope).where("users.created_at", ">=", since)),
    activeStudentsCount: (
      await sessions(scope)
        .where("exercise_sessions.started_at", ">=", since)
        .select(sql<number>`COUNT(DISTINCT exercise_sessions.student_id)`.as("count"))
        .executeTakeFirstOrThrow()
    ).count,
    medals: await medalsAwarded(scope),
    assignmentsCount: await countOf(assignments(scope)),
    appOpeners: await appOpeners(scope),
    schools: await coverage(scope),
    classroomsCount: await countOf(classrooms(scope)),
    levels: await levels(tally(placed, "levelId")),
    placedStudentsCount: placedCount,
    unplacedStudentsCount: drena ? null : accounts.students - placedCount,
    drenas: await drenaRows(scope, placed),
    schoolRows: drena ? await new DrenaSchoolsQuery().rows({ drenaId: drena.id, year, since }) : null,
  }
}

async function countOf<T extends keyof DB>(scope: SelectQueryBuilder<DB, T, object>): Promise<number> {
  return (await scope.select(countAll).executeTakeFirstOrThrow()).count
}

async function findDrena(publicId: string | null): Promise<Drena | null> {
  if (publicId === null || isBlank(publicId)) return null
  const row = await db()
    .selectFrom("drenas")
    .where("public_id", "=", publicId)
    .select(["id", "public_id as publicId", "name"])
    .executeTakeFirst()
  return row ?? null
}

/** Un élève est placé par sa classe principale, non quittée, active, de l'année scolaire (ADR-0040, ADR-0041). */
function placements({ year, drena }: Territory) {
  const scope = db()
    .selectFrom("classroom_students")
    .innerJoin("users", "users.id", "classroom_students.student_id")
    .innerJoin("classrooms", "classrooms.id", "classroom_students.classroom_id")
    .innerJoin("schools", "schools.id", "classrooms.school_id")
    .where("classroom_students.primary", "=", true)
    .where("classroom_students.left_at", "is", null)
    .where("users.anonymized_at", "is", null)
    .where("classrooms.status", "=", "active")
    .where("classrooms.school_year", "=", year)
  return drena ? scope.where("schools.drena_id", "=", drena.id) : scope
}

/**
 * Un rattachement par établissement, principal ou non (ADR-0094 §4.6) : un enseignant compte dans chaque DRENA où il est rattaché, et une
 * ligne de DRENA est la somme de ses établissements ; les comptes le comptent une fois (accountsByRole).
 */
function teacherPlacements({ drena }: Territory) {
  const scope = db()
    .selectFrom("teacher_schools")
    .innerJoin("users", "users.id", "teacher_schools.teacher_id")
    .innerJoin("schools", "schools.id", "teacher_schools.school_id")
    .where("users.anonymized_at", "is", null)
  return drena ? scope.where("schools.drena_id", "=", drena.id) : scope
}

const placedIds = (territory: Territory) => placements(territory).select("classroom_students.student_id")

/** Sous un filtre, seuls comptent les élèves placés et les enseignants rattachés à la DRENA. */
function territorialUsers(territory: Territory) {
  const users = db().selectFrom("users")
  if (!territory.drena) return users.where("users.anonymized_at", "is", null)
  return users.where((eb) =>
    eb.or([
      eb("users.id", "in", placedIds(territory)),
      eb("users.id", "in", teacherPlacements(territory).select("teacher_schools.teacher_id")),
    ]),
  )
}

/** Des comptes : l'enseignant de deux établissements de la DRENA compte une fois ici, dans chacun sur les lignes (ADR-0094 §4.6). */
async function accountsByRole(territory: Territory, placedCount: number): Promise<TeamDashboardAccounts> {
  if (territory.drena) {
    const { count } = await teacherPlacements(territory)
      .select(sql<number>`COUNT(DISTINCT teacher_schools.teacher_id)`.as("count"))
      .executeTakeFirstOrThrow()
    return { students: placedCount, teachers: count, team: null }
  }
  const counts = countsBy(
    await db().selectFrom("users").where("anonymized_at", "is", null).groupBy("role").select(["role as key", countAll]).execute(),
  )
  return { students: counts.get("student") ?? 0, teachers: counts.get("teacher") ?? 0, team: counts.get("team") ?? 0 }
}

function assignments({ since, drena }: Scope) {
  const scope = db()
    .selectFrom("classroom_assignments")
    .innerJoin("classrooms", "classrooms.id", "classroom_assignments.classroom_id")
    .innerJoin("schools", "schools.id", "classrooms.school_id")
    .where("classroom_assignments.assigned_at", ">=", since)
  return drena ? scope.where("schools.drena_id", "=", drena.id) : scope
}

function sessions(territory: Territory) {
  const scope = db()
    .selectFrom("exercise_sessions")
    .innerJoin("users", "users.id", "exercise_sessions.student_id")
    .where("users.anonymized_at", "is", null)
  return territory.drena ? scope.where("exercise_sessions.student_id", "in", placedIds(territory)) : scope
}

/**
 * Les médailles décernées dans la période, une par élève et exercice, à leur palier du moment ; élèves non anonymisés, placés sous un
 * filtre DRENA. Une répartition, jamais une moyenne.
 */
async function medalsAwarded(scope: Scope): Promise<Record<BadgeLevel, number>> {
  const awarded = db()
    .selectFrom("exercise_badges")
    .innerJoin("users", "users.id", "exercise_badges.student_id")
    .where("users.anonymized_at", "is", null)
    .where("exercise_badges.awarded_at", ">=", scope.since)
  const counts = countsBy(
    await (scope.drena ? awarded.where("exercise_badges.student_id", "in", placedIds(scope)) : awarded)
      .groupBy("exercise_badges.level")
      .select(["exercise_badges.level as key", countAll])
      .execute(),
  )
  return Object.fromEntries(Grading.BADGE_ORDER.map((level) => [level, counts.get(level) ?? 0])) as Record<BadgeLevel, number>
}

/**
 * Une seule lecture groupée par rôle, sur les comptes du territoire (non anonymisés), comme les inscrits. Un compte ouvert par les deux
 * canaux compte une fois ; la part Android en est un sous-ensemble.
 */
async function appOpeners(scope: Scope): Promise<AppOpeners> {
  const { since } = scope
  const rows = await territorialUsers(scope)
    .where("users.anonymized_at", "is", null)
    .where((eb) => eb.or([eb("users.app_opened_at", ">=", since), eb("users.android_opened_at", ">=", since)]))
    .groupBy("users.role")
    .select(["users.role", countAll, sql<number>`COUNT(*) FILTER (WHERE users.android_opened_at >= ${since})`.as("android")])
    .execute()
  const of = (role: string) => rows.find((row) => row.role === role) ?? { count: 0, android: 0 }
  return {
    students: of("student").count,
    teachers: of("teacher").count,
    androidStudents: of("student").android,
    androidTeachers: of("teacher").android,
  }
}

function classrooms({ year, drena }: Territory) {
  const scope = db()
    .selectFrom("classrooms")
    .innerJoin("schools", "schools.id", "classrooms.school_id")
    .where("classrooms.status", "=", "active")
    .where("classrooms.school_year", "=", year)
  return drena ? scope.where("schools.drena_id", "=", drena.id) : scope
}

function activeSchools({ drena }: Territory) {
  const scope = db().selectFrom("schools").where("schools.status", "=", "active")
  return drena ? scope.where("schools.drena_id", "=", drena.id) : scope
}

/** Une seule lecture : les établissements actifs, et combien ont une classe, un enseignant, un élève placé (ADR-0062). */
const coverage = (territory: Territory): Promise<SchoolCoverage> =>
  activeSchools(territory)
    .select([
      sql<number>`COUNT(*)`.as("active"),
      sql<number>`COUNT(*) FILTER (WHERE EXISTS (SELECT 1 FROM classrooms WHERE classrooms.school_id = schools.id
        AND classrooms.status = 'active' AND classrooms.school_year = ${territory.year}))`.as("withClassroom"),
      sql<number>`COUNT(*) FILTER (WHERE EXISTS (SELECT 1 FROM teacher_schools JOIN users ON users.id = teacher_schools.teacher_id
        WHERE teacher_schools.school_id = schools.id AND users.anonymized_at IS NULL))`.as("withTeacher"),
      sql<number>`COUNT(*) FILTER (WHERE EXISTS (SELECT 1 FROM classroom_students
        JOIN classrooms ON classrooms.id = classroom_students.classroom_id JOIN users ON users.id = classroom_students.student_id
        WHERE classrooms.school_id = schools.id AND classroom_students.primary AND classroom_students.left_at IS NULL
        AND classrooms.status = 'active' AND classrooms.school_year = ${territory.year} AND users.anonymized_at IS NULL))`.as(
        "withStudent",
      ),
    ])
    .executeTakeFirstOrThrow()

/**
 * Une seule lecture des élèves placés, groupée par (niveau, DRENA) : le total, la répartition par niveau et les lignes par DRENA en
 * découlent, sur la même définition. Actif : au moins une session commencée dans la période (ADR-0062).
 */
const placedStudents = (scope: Scope): Promise<Placed[]> =>
  placements(scope)
    .groupBy(["classrooms.level_id", "schools.drena_id"])
    .select(["classrooms.level_id as levelId", "schools.drena_id as drenaId"])
    .select([sql<number>`COUNT(*)`.as("students"), activeCount(scope.since).as("active")])
    .execute()

/** { niveau ou DRENA => nombre } */
const tally = (placed: Placed[], key: "levelId" | "drenaId", value: "students" | "active" = "students"): Map<number, number> =>
  new Map([...Map.groupBy(placed, (row) => row[key])].map(([id, rows]) => [id, sumOf(rows.map((row) => row[value]))]))

/** Tous les niveaux, par position, même vides : la répartition se lit sur l'échelle entière. */
async function levels(placed: Map<number, number>): Promise<LevelShare[]> {
  const total = sumOf([...placed.values()])
  const rows = await db().selectFrom("levels").orderBy("position").select(["id", "slug", "name"]).execute()
  return rows.map(({ id, slug, name }) => {
    const studentsCount = placed.get(id) ?? 0
    return { slug, name, studentsCount, percent: total === 0 ? 0 : Math.round((studentsCount * 100) / total) }
  })
}

/** Une lecture groupée par dimension, jamais une par DRENA ; tri par élèves décroissants, puis par nom. */
async function drenaRows(territory: Territory, placed: Placed[]): Promise<TeamDashboardDrenaRow[]> {
  const byDrena = ["schools.drena_id as key", countAll] as const
  const schools = countsBy(await activeSchools(territory).groupBy("schools.drena_id").select(byDrena).execute())
  const classes = countsBy(await classrooms(territory).groupBy("schools.drena_id").select(byDrena).execute())
  const teachers = countsBy(await teacherPlacements(territory).groupBy("schools.drena_id").select(byDrena).execute())
  const students = tally(placed, "drenaId")
  const active = tally(placed, "drenaId", "active")
  const all = db().selectFrom("drenas").orderBy("name").select(["id", "public_id as publicId", "name"])
  const drenas = await (territory.drena ? all.where("id", "=", territory.drena.id) : all).execute()
  return drenas
    .map(({ id, publicId, name }) => ({
      publicId,
      name,
      schoolsCount: schools.get(id) ?? 0,
      classroomsCount: classes.get(id) ?? 0,
      teachersCount: teachers.get(id) ?? 0,
      studentsCount: students.get(id) ?? 0,
      activeStudentsCount: active.get(id) ?? 0,
    }))
    .sort((a, b) => b.studentsCount - a.studentsCount)
}

async function recentSignups(scope: Scope): Promise<SignupRow[]> {
  const users = await territorialUsers(scope)
    .where("users.anonymized_at", "is", null)
    .orderBy("users.created_at", "desc")
    .orderBy("users.id", "desc")
    .limit(RECENT)
    .select(["users.id", "users.public_id", "users.first_name", "users.last_name", "users.role", "users.contact", "users.created_at"])
    .execute()
  const ids = users.map(({ id }) => id)
  const placed = await placements({ year: scope.year, drena: null })
    .where("classroom_students.student_id", "=", anyId(ids))
    .select(["classroom_students.student_id as userId", "schools.name"])
    .execute()
  const attached = await db()
    .selectFrom("teacher_schools")
    .innerJoin("schools", "schools.id", "teacher_schools.school_id")
    .where("teacher_schools.teacher_id", "=", anyId(ids))
    .where("teacher_schools.primary", "=", true)
    .select(["teacher_schools.teacher_id as userId", "schools.name"])
    .execute()
  const schools = new Map([...placed, ...attached].map(({ userId, name }) => [userId, name]))
  return users.map((user) => ({
    publicId: user.public_id,
    displayName: `${user.first_name} ${user.last_name}`,
    role: user.role,
    schoolName: schools.get(user.id) ?? null,
    contact: Contact.mask(user.contact),
    createdAt: user.created_at,
  }))
}
