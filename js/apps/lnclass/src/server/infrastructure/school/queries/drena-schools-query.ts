import { db, sql } from "@lnclass/db"
import type { SqlBool } from "kysely"
import { clampPage, type PageParam } from "#server/infrastructure/catalog/queries/course-catalog-query.ts"
import { TextSearch } from "#server/infrastructure/shared/text-search.ts"
import { anyText, countAll } from "./sql.ts"

export type DrenaSchoolRow = {
  publicId: string
  name: string
  status: string
  classroomsCount: number
  teachersCount: number
  studentsCount: number
  activeStudentsCount: number
}
type Drena = { publicId: string; name: string }
export type DrenaSchoolsPage = { drena: Drena; rows: DrenaSchoolRow[]; page: number; pages: number; total: number }

const PER_PAGE = 25
// Un établissement non actif reste listé tant qu'il compte quelque chose : la somme des lignes égale la ligne DRENA. Un élève placé
// l'est dans une classe active de l'année : un établissement qui en a un a déjà une classe comptée.
const LISTED = sql<SqlBool>`(schools.status = 'active' OR classroom_counts.school_id IS NOT NULL OR teacher_counts.school_id IS NOT NULL)`

/** Les établissements d'une DRENA, sous sa ligne du tableau de bord de l'équipe. */
export class DrenaSchoolsQuery {
  static readonly PER_PAGE = PER_PAGE

  /**
   * Toutes les lignes de la DRENA, triées, en une requête : TeamDashboardQuery les lit avec ses chiffres, dans la même entrée de cache
   * en vue « année » (ADR-0062). since : début de la période.
   */
  async rows(input: { drenaId: number; year: string; since: Date }): Promise<DrenaSchoolRow[]> {
    const { drenaId, year } = input
    const activeStudentsCount = sql<number>`COALESCE(student_counts.active_count, 0)`
    const studentsCount = sql<number>`COALESCE(student_counts.count, 0)`
    return db()
      .selectFrom("schools")
      .leftJoin(classroomsBySchool(drenaId, year).as("classroom_counts"), "classroom_counts.school_id", "schools.id")
      .leftJoin(teachersBySchool(drenaId).as("teacher_counts"), "teacher_counts.school_id", "schools.id")
      .leftJoin(studentsBySchool(input).as("student_counts"), "student_counts.school_id", "schools.id")
      .where("schools.drena_id", "=", drenaId)
      .where(LISTED)
      .orderBy(studentsCount, "desc")
      .orderBy("schools.name")
      .orderBy("schools.id")
      .select(["schools.public_id as publicId", "schools.name", "schools.status"])
      .select([
        sql<number>`COALESCE(classroom_counts.count, 0)`.as("classroomsCount"),
        sql<number>`COALESCE(teacher_counts.count, 0)`.as("teachersCount"),
        studentsCount.as("studentsCount"),
        activeStudentsCount.as("activeStudentsCount"),
      ])
      .execute()
  }

  /**
   * rows : les lignes de la DRENA (#rows) ; search, page : textes de l'URL. Une page invalide vaut 1, trop grande la dernière. Aucune
   * requête sans recherche.
   */
  async page(input: { drena: Drena; rows: DrenaSchoolRow[]; search?: string | null; page?: PageParam }): Promise<DrenaSchoolsPage> {
    const { drena, search = null } = input
    const rows = await matching(input.rows, search)
    const { page, pages } = clampPage(input.page ?? 1, rows.length, PER_PAGE)
    return {
      drena: { publicId: drena.publicId, name: drena.name },
      rows: rows.slice((page - 1) * PER_PAGE, page * PER_PAGE),
      page,
      pages,
      total: rows.length,
    }
  }
}

/** La recherche garde sa définition (TextSearch, en SQL) ; elle filtre les lignes déjà lues, dans leur ordre. */
async function matching(rows: DrenaSchoolRow[], search: string | null): Promise<DrenaSchoolRow[]> {
  const condition = TextSearch.condition(search, { columns: ["schools.name"] })
  if (!condition) return rows
  const found = await db()
    .selectFrom("schools")
    .where("public_id", "=", anyText(rows.map(({ publicId }) => publicId)))
    .where(condition)
    .select("public_id")
    .execute()
  const ids = new Set(found.map((row) => row.public_id))
  return rows.filter(({ publicId }) => ids.has(publicId))
}

// Les définitions de TeamDashboardQuery, lues sur la seule DRENA et groupées par établissement (ADR-0062) : une définition qui change,
// change dans les deux lectures (testé).

/** Classes actives de l'année scolaire. */
const classroomsBySchool = (drenaId: number, year: string) =>
  db()
    .selectFrom("classrooms")
    .innerJoin("schools", "schools.id", "classrooms.school_id")
    .where("classrooms.status", "=", "active")
    .where("classrooms.school_year", "=", year)
    .where("schools.drena_id", "=", drenaId)
    .groupBy("classrooms.school_id")
    .select(["classrooms.school_id", countAll])

/** Enseignants rattachés, principal ou non : un enseignant compte dans chaque établissement où il est rattaché (ADR-0094 §4.6). */
const teachersBySchool = (drenaId: number) =>
  db()
    .selectFrom("teacher_schools")
    .innerJoin("users", "users.id", "teacher_schools.teacher_id")
    .innerJoin("schools", "schools.id", "teacher_schools.school_id")
    .where("users.anonymized_at", "is", null)
    .where("schools.drena_id", "=", drenaId)
    .groupBy("teacher_schools.school_id")
    .select(["teacher_schools.school_id", countAll])

/** Élèves placés : classe principale, non quittée, active, de l'année ; actifs : au moins une session commencée dans la période. */
const studentsBySchool = ({ drenaId, year, since }: { drenaId: number; year: string; since: Date }) =>
  db()
    .selectFrom("classroom_students")
    .innerJoin("users", "users.id", "classroom_students.student_id")
    .innerJoin("classrooms", "classrooms.id", "classroom_students.classroom_id")
    .innerJoin("schools", "schools.id", "classrooms.school_id")
    .where("classroom_students.primary", "=", true)
    .where("classroom_students.left_at", "is", null)
    .where("users.anonymized_at", "is", null)
    .where("classrooms.status", "=", "active")
    .where("classrooms.school_year", "=", year)
    .where("schools.drena_id", "=", drenaId)
    .groupBy("classrooms.school_id")
    .select(["classrooms.school_id", countAll, activeCount(since).as("active_count")])

/** Parmi des élèves placés, ceux qui ont commencé une session depuis `since`. */
export const activeCount = (since: Date) =>
  sql<number>`COUNT(*) FILTER (WHERE classroom_students.student_id IN
    (SELECT exercise_sessions.student_id FROM exercise_sessions WHERE exercise_sessions.started_at >= ${since}))`
