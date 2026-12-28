import { db, sql } from "@lnclass/db"
import { SchoolYear } from "@lnclass/domain/classroom/entities/school-year"
import { Contact } from "@lnclass/domain/identity/entities/contact"
import { type CalendarDate, toCalendarDate } from "@lnclass/domain/shared/calendar-date"
import { systemClock } from "@lnclass/domain/shared/clock"
import { isBlank, NaturalKey, strip } from "@lnclass/domain/shared/natural-key"
import type { RawBuilder, SqlBool } from "kysely"
import { clampPage, type PageParam } from "#server/infrastructure/catalog/queries/course-catalog-query.ts"

const PER_PAGE = 20
const MIN_LENGTH = 2
const MIN_DIGITS = 4
const ROLES = ["student", "teacher"]
/** Un terme fait seulement de chiffres et de séparateurs est un numéro. */
const NUMBER = /^[\d\t-\r .+-]+$/

// La même table que la liste des établissements ; « œ » et « æ » n'y sont pas, contrairement à TextSearch.
const ACCENTED = "àâäçéèêëîïôöùûüÿÀÂÄÇÉÈÊËÎÏÔÖÙÛÜŸ"
const PLAIN = "aaaceeeeiioouuuyaaaceeeeiioouuuy"
const searchable = (name: RawBuilder<unknown>) => sql`translate(lower(${name}), ${sql.lit(ACCENTED)}, ${sql.lit(PLAIN)})`

/** Élève : classroomName, classroomsCount null ; enseignant : classroomName null, classes enseignées cette année. */
type Place = { schoolName: string | null; classroomName: string | null; classroomsCount: number | null }
export type AccountSearchQueryRow = Place & { publicId: string; displayName: string; role: string; contact: string | null }
export type AccountSearchQueryPage = {
  rows: AccountSearchQueryRow[]
  totalCount: number
  page: number
  pages: number
  term: string
  tooShort: boolean
}

const NOWHERE: Place = { schoolName: null, classroomName: null, classroomsCount: null }

/** L'équipe retrouve un élève ou un enseignant par son nom ou un morceau de son numéro, masqué (ADR-0062, UDR-0049). */
export class AccountSearchQuery {
  static readonly PER_PAGE = PER_PAGE
  static readonly MIN_LENGTH = MIN_LENGTH
  static readonly MIN_DIGITS = MIN_DIGITS
  static readonly ROLES = ROLES

  /** Quatre requêtes : le compte, la page, les classes des élèves, les établissements des enseignants. */
  async call(input: { term: string | null; page?: PageParam; today?: CalendarDate }): Promise<AccountSearchQueryPage> {
    const term = strip(input.term ?? "")
    const condition = conditionFor(term)
    if (condition === null) return { rows: [], totalCount: 0, page: 1, pages: 1, term, tooShort: !isBlank(term) }

    const found = db().selectFrom("users").where("role", "in", ROLES).where("anonymized_at", "is", null).where(condition)
    const { totalCount } = await found.select((eb) => eb.fn.countAll<number>().as("totalCount")).executeTakeFirstOrThrow()
    const { page, pages } = clampPage(input.page ?? 1, totalCount, PER_PAGE)
    const users = await found
      .select(["id", "public_id", "first_name", "last_name", "role", "contact"])
      .orderBy("last_name")
      .orderBy("first_name")
      .orderBy("id")
      .offset((page - 1) * PER_PAGE)
      .limit(PER_PAGE)
      .execute()

    const ids = users.map(({ id }) => id)
    const year = SchoolYear.current(input.today ?? toCalendarDate(systemClock.now()))
    const students = await studentPlaces(ids, year)
    const teachers = await teacherPlaces(ids, year)
    const rows = users.map((user) => ({
      publicId: user.public_id,
      displayName: `${user.first_name} ${user.last_name}`,
      role: user.role,
      ...((user.role === "student" ? students : teachers).get(user.id) ?? NOWHERE),
      contact: Contact.mask(user.contact),
    }))
    return { rows, totalCount, page, pages, term, tooShort: false }
  }
}

/** null quand le terme est trop court pour être cherché. Le nom se lit dans les deux ordres, sans casse ni accents. */
function conditionFor(term: string): RawBuilder<SqlBool> | null {
  if (NUMBER.test(term)) {
    const digits = term.replace(/\D/g, "")
    return digits.length < MIN_DIGITS ? null : sql<SqlBool>`users.contact LIKE ${`%${digits}%`}`
  }
  const text = NaturalKey.normalize(term)
  if (text.length < MIN_LENGTH) return null
  const pattern = `%${text.replace(/[\\%_]/g, "\\$&")}%`
  return sql<SqlBool>`(${searchable(sql`users.first_name || ' ' || users.last_name`)} LIKE ${pattern}
    OR ${searchable(sql`users.last_name || ' ' || users.first_name`)} LIKE ${pattern})`
}

/** La classe principale, non quittée, active, de l'année (ADR-0040, ADR-0041). */
async function studentPlaces(ids: readonly number[], year: string): Promise<Map<number, Place>> {
  const { rows } = await sql<{ id: number; schoolName: string; classroomName: string }>`
    SELECT cs.student_id AS id, schools.name AS "schoolName", classrooms.name AS "classroomName"
      FROM classroom_students cs JOIN classrooms ON classrooms.id = cs.classroom_id JOIN schools ON schools.id = classrooms.school_id
     WHERE cs.student_id = ANY(${ids}) AND cs."primary" AND cs.left_at IS NULL
       AND classrooms.status = 'active' AND classrooms.school_year = ${year}`.execute(db())
  return new Map(rows.map(({ id, ...place }) => [id, { ...place, classroomsCount: null }]))
}

/** L'établissement principal, et le nombre de classes actives de l'année enseignées, en une lecture. */
async function teacherPlaces(ids: readonly number[], year: string): Promise<Map<number, Place>> {
  const { rows } = await sql<{ id: number; schoolName: string; classroomsCount: number }>`
    SELECT ts.teacher_id AS id, schools.name AS "schoolName",
           (SELECT COUNT(*) FROM classrooms JOIN teacher_classrooms tc ON tc.classroom_id = classrooms.id
             WHERE classrooms.status = 'active' AND classrooms.school_year = ${year} AND tc.teacher_id = ts.teacher_id) AS "classroomsCount"
      FROM teacher_schools ts JOIN schools ON schools.id = ts.school_id
     WHERE ts.teacher_id = ANY(${ids}) AND ts."primary"`.execute(db())
  return new Map(rows.map(({ id, ...place }) => [id, { ...place, classroomName: null }]))
}
