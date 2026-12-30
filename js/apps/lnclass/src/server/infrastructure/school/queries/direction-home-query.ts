import { db } from "@lnclass/db"
import { AdoptionWindow } from "@lnclass/domain/school/entities/adoption-window"
import { type ClassroomFacts, type DirectionAlert, DirectionAlerts } from "@lnclass/domain/school/entities/direction-alerts"
import { LevelComparison } from "@lnclass/domain/school/entities/level-comparison"
import { TeacherAdoption, type TeacherAdoptionResult } from "@lnclass/domain/school/entities/teacher-adoption"
import { type CalendarDate, toCalendarDate } from "@lnclass/domain/shared/calendar-date"
import { systemClock } from "@lnclass/domain/shared/clock"
import { type Cache, databaseCache } from "#server/infrastructure/shared/cache.ts"
import { DirectionWindowQuery } from "./direction-window-query.ts"
import { SchoolTeachersQuery } from "./school-teachers-query.ts"
import { anyText, countAll, countsBy, currentSchoolYear, sumOf } from "./sql.ts"
import { type StudentWorkClassroomRow, StudentWorkQuery } from "./student-work-query.ts"

/** done sur total ; total à 0 s'écrit « — », jamais « 0 sur 0 ». */
export type DirectionHomeRatio = { done: number; total: number }
/** workedChange : écart, en élèves, avec les 7 jours d'avant ; null sans élève qui ait travaillé alors. */
export type DirectionHomeFigures = {
  classrooms: number
  studentsWorked: DirectionHomeRatio
  workedChange: number | null
  submitted: DirectionHomeRatio
}
/**
 * submitted, expected : devoirs rendus et attendus (élèves présents × devoirs) des devoirs donnés dans la fenêtre ; weakest : le seul
 * niveau qui reçoit un détail (LevelComparison).
 */
export type DirectionHomeLevelRow = {
  slug: string
  name: string
  classroomsCount: number
  submitted: number
  expected: number
  weakest: boolean
}
export type DirectionHome = {
  schoolName: string | null
  schoolType: string | null
  schoolActive: boolean
  schoolYear: string
  window: AdoptionWindow
  adoption: TeacherAdoptionResult
  figures: DirectionHomeFigures
  levels: DirectionHomeLevelRow[]
  alerts: DirectionAlert[]
}
type Kept = Omit<DirectionHome, "window">
type Counts = ReadonlyMap<string, number>

/**
 * ADR-0065, amendement du 2026-10-04 : l'accueil garde 5 minutes ses chiffres et ses alertes, sans invalidation fine. CACHE_VERSION
 * change avec une définition ou la forme de DirectionHome.
 */
const CACHE_TTL_MS = 5 * 60_000
const CACHE_VERSION = 3

/** Accueil de la direction : adoption des enseignants, trois chiffres, lignes de niveau et alertes de classe, sur les 7 derniers jours. */
export class DirectionHomeQuery {
  static readonly CACHE_TTL_MS = CACHE_TTL_MS
  static readonly CACHE_VERSION = CACHE_VERSION
  readonly #cache: Cache

  constructor({ cache = databaseCache }: { cache?: Cache } = {}) {
    this.#cache = cache
  }

  /**
   * schoolId vient toujours du compte de la direction (ADR-0065), jamais de l'adresse. Une entrée par établissement et par année : rien
   * ne dépend de l'acteur. today : le jour qui clôt la fenêtre ; il entre dans la clé, l'entrée de la veille ne sert pas.
   */
  async call(input: { schoolId: number; schoolYear?: string; today?: CalendarDate }): Promise<DirectionHome> {
    const { schoolId, today = toCalendarDate(systemClock.now()) } = input
    const schoolYear = input.schoolYear ?? currentSchoolYear()
    // Hors du cache, qui ne rendrait que ses deux dates : elle ne dépend que du jour.
    const window = AdoptionWindow.ending(today)
    const key = ["direction_home", `v${CACHE_VERSION}`, schoolId, schoolYear, today]
    const kept = await this.#cache.fetch(key, { expiresInMs: CACHE_TTL_MS }, () => read(schoolId, schoolYear, window))
    return { ...kept, window }
  }
}

async function read(schoolId: number, schoolYear: string, window: AdoptionWindow): Promise<Kept> {
  const overview = await new StudentWorkQuery().classrooms({ schoolId, schoolYear, medals: false })
  const reads = new DirectionWindowQuery()
  const given = await reads.assignmentsGiven({ schoolId, schoolYear, span: window.current })
  const handed = await reads.handedIn({ schoolId, schoolYear, span: window.current })
  const school = await db().selectFrom("schools").where("id", "=", schoolId).select(["school_type", "status"]).executeTakeFirst()
  const schoolActive = school?.status === "active"
  const rows = overview.classrooms
  const { teachers } = await new SchoolTeachersQuery().call({ schoolId, schoolYear })
  const adoption = TeacherAdoption.call({ teachers: await reads.teachers({ schoolId, rows: teachers }), window })
  const worked = await reads.studentsWorked({ schoolId, schoolYear, window })
  const taught = await teachersByClassroom(rows.map(({ publicId }) => publicId))
  return {
    schoolName: overview.schoolName,
    schoolType: school?.school_type ?? null,
    schoolActive,
    schoolYear,
    adoption,
    figures: {
      classrooms: rows.length,
      studentsWorked: { done: worked.current, total: overview.studentsCount },
      workedChange: worked.previous === 0 ? null : worked.current - worked.previous,
      submitted: { done: sumOf([...handed.values()]), total: expectedOf(rows, given) },
    },
    levels: levels(rows, given, handed),
    alerts: DirectionAlerts.call({ schoolActive, classrooms: facts(rows, taught, given) }),
  }
}

const expectedOf = (rows: readonly StudentWorkClassroomRow[], given: Counts): number =>
  sumOf(rows.map((row) => row.studentsCount * (given.get(row.publicId) ?? 0)))

/** { public_id => enseignants déclarés } ; un compte anonymisé n'enseigne plus (il n'est pas sur la page « Enseignants »). */
async function teachersByClassroom(publicIds: string[]): Promise<Counts> {
  return countsBy(
    await db()
      .selectFrom("teacher_classrooms")
      .innerJoin("classrooms", "classrooms.id", "teacher_classrooms.classroom_id")
      .innerJoin("users", "users.id", "teacher_classrooms.teacher_id")
      .where("classrooms.public_id", "=", anyText(publicIds))
      .where("users.anonymized_at", "is", null)
      .groupBy("classrooms.public_id")
      .select(["classrooms.public_id as key", countAll])
      .execute(),
  )
}

const facts = (rows: readonly StudentWorkClassroomRow[], teachers: Counts, given: Counts): ClassroomFacts[] =>
  rows.map(({ publicId, name, levelSlug, studentsCount }) => ({
    publicId,
    name,
    levelSlug,
    studentsCount,
    teachersCount: teachers.get(publicId) ?? 0,
    assignmentsInWindow: given.get(publicId) ?? 0,
  }))

/** Σ rendus sur Σ attendus des classes du niveau, jamais la moyenne de leurs taux. */
function levels(rows: readonly StudentWorkClassroomRow[], given: Counts, handed: Counts): DirectionHomeLevelRow[] {
  const built = [...Map.groupBy(rows, (row) => row.levelSlug)].map(([slug, levelRows]) => ({
    slug,
    name: levelRows[0]?.levelName ?? "",
    classroomsCount: levelRows.length,
    submitted: sumOf(levelRows.map((row) => handed.get(row.publicId) ?? 0)),
    expected: expectedOf(levelRows, given),
  }))
  const weakest = LevelComparison.weakestSlug(built)
  return built.map((level) => ({ ...level, weakest: level.slug === weakest }))
}
