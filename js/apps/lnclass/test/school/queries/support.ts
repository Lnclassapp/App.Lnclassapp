import type {
  ClassroomAssignmentsTable,
  ClassroomsTable,
  DrenasTable,
  LevelsTable,
  MaterialsTable,
  SchoolStaffsTable,
  SchoolsTable,
  UsersTable,
} from "@lnclass/db"
import { create, nextNumber } from "@lnclass/db/testing"
import { SchoolYear } from "@lnclass/domain/classroom/entities/school-year"
import { parameterize } from "@lnclass/domain/school/entities/ruby-text"
import { toCalendarDate } from "@lnclass/domain/shared/calendar-date"
import type { Insertable } from "kysely"
import { onTestFinished, vi } from "vitest"
import * as assessment from "../../assessment/queries/support.ts"

export { create, inRollback } from "@lnclass/db/testing"
export { database, update } from "../../assessment/queries/support.ts"

type Attributes<T> = Partial<Insertable<T>>
export type Id = { id: number }

export const HOUR = 3_600_000
export const DAY = 24 * HOUR
export const YEAR = "2026-2027"
export const hoursAgo = (hours: number, from = new Date()): Date => new Date(from.getTime() - hours * HOUR)
export const daysAgo = (days: number, from = new Date()): Date => hoursAgo(24 * days, from)
export const currentYear = (): string => SchoolYear.current(toCalendarDate(new Date()))
export const lastYear = (): string => SchoolYear.current(toCalendarDate(daysAgo(365)))

export const drena = (name = `DRENA ${nextNumber()}`, attributes: Attributes<DrenasTable> = {}) =>
  create("drenas", { name, slug: `drena-${parameterize(name)}`, ...attributes })
export const school = async (attributes: Attributes<SchoolsTable> = {}) =>
  create("schools", {
    drena_id: attributes.drena_id ?? (await drena()).id,
    name: `Lycée moderne ${nextNumber()}`,
    school_type: "public",
    cycle: "both",
    created_at: new Date(),
    ...attributes,
  })
export const level = (name = `Niveau ${nextNumber()}`, position = 100_000 + nextNumber(), attributes: Attributes<LevelsTable> = {}) =>
  create("levels", { name, slug: parameterize(name), position, cycle: "second", ...attributes })
export const series = (name = `S${nextNumber()}`) => create("series", { name, slug: parameterize(name) })
export const material = (name = `Matière ${nextNumber()}`, attributes: Attributes<MaterialsTable> = {}) =>
  create("materials", { name, slug: parameterize(name), category: "science", ...attributes })

export const classroom = async (attributes: Attributes<ClassroomsTable> = {}) =>
  create("classrooms", {
    school_id: attributes.school_id ?? (await school()).id,
    level_id: attributes.level_id ?? (await level()).id,
    name: `Classe ${nextNumber()}`,
    school_year: currentYear(),
    ...(attributes.status === "archived" ? { archived_at: new Date() } : {}),
    ...attributes,
  })

type Membership = {
  classroom?: Id | undefined
  joinedVia?: string | undefined
  joinedAt?: Date | undefined
  leftAt?: Date | null | undefined
  primary?: boolean | undefined
}
export const join = (student: Id, classroom: Id, options: Omit<Membership, "classroom"> = {}) =>
  create("classroom_students", {
    classroom_id: classroom.id,
    student_id: student.id,
    primary: options.primary ?? !options.leftAt,
    joined_via: options.joinedVia ?? "standard",
    joined_at: options.joinedAt ?? new Date(),
    left_at: options.leftAt ?? null,
  })
/** L'élève quitte ses classes, sans que sa classe principale change. */
export const leave = ({ id }: Id): Promise<void> => assessment.leave(id)
/** Un élève, inscrit dans la classe donnée comme classe principale. */
export async function student({ classroom, joinedVia, joinedAt, leftAt, ...attributes }: Membership & Attributes<UsersTable> = {}) {
  const user = await create("users", { created_at: new Date(), ...attributes, role: "student" })
  if (classroom) await join(user, classroom, { joinedVia, joinedAt, leftAt })
  return user
}

type Teaching = {
  school?: Id | null
  materials?: Id[]
  classrooms?: { id: number; school_id: number }[]
  joinedVia?: string | undefined
  at?: Date | undefined
}
/** Rattaché, sauf school null, à l'établissement donné, sinon à celui de sa première classe, sinon à un nouveau. */
export async function teacher({
  materials,
  classrooms = [],
  joinedVia = "standard",
  at,
  ...given
}: Teaching & Attributes<UsersTable> = {}) {
  const { school: own, ...attributes } = given
  const user = await create("users", { created_at: new Date(), gender: "female", ...attributes, role: "teacher" })
  await create("teacher_profiles", { user_id: user.id, joined_via: joinedVia })
  const schoolId = own === null ? null : (own?.id ?? classrooms[0]?.school_id ?? (await school()).id)
  if (schoolId !== null) await attach(user, { id: schoolId }, { primary: true, materials: materials ?? [await material()], at })
  for (const { id } of classrooms) await create("teacher_classrooms", { teacher_id: user.id, classroom_id: id })
  return user
}

/** Un établissement de plus pour un enseignant, avec ses matières là-bas. */
export async function attach(user: Id, school: Id, options: { primary?: boolean; materials?: Id[]; at?: Date | undefined } = {}) {
  const { primary = false, materials = [], at = new Date() } = options
  await teaches(user, school, materials)
  return create("teacher_schools", { teacher_id: user.id, school_id: school.id, primary, created_at: at })
}
export async function teaches(user: Id, school: Id, materials: Id[]): Promise<void> {
  for (const [index, { id }] of materials.entries()) {
    const created_at = new Date(Date.now() - (materials.length - index) * 1000)
    await create("teacher_school_materials", { teacher_id: user.id, school_id: school.id, material_id: id, created_at })
  }
}

export async function direction(school: Id, staff: Attributes<SchoolStaffsTable> = {}, attributes: Attributes<UsersTable> = {}) {
  const user = await create("users", { created_at: new Date(), ...attributes, role: "school_admin" })
  await create("school_staffs", {
    user_id: user.id,
    school_id: school.id,
    joined_via: "invitation",
    position: "deputy",
    created_at: new Date(),
    ...(staff.archived_at && !staff.archived_by_id ? { archived_by_id: (await create("users", { role: "team" })).id } : {}),
    ...staff,
  })
  return user
}

/** Un devoir de la classe, donné maintenant par un enseignant de la classe, sur un exercice neuf. */
export async function assignment(classroom: { id: number; school_id: number }, attributes: Attributes<ClassroomAssignmentsTable> = {}) {
  const by = attributes.assigned_by_id ?? (await teacher({ school: { id: classroom.school_id } })).id
  const exercise = attributes.assignable_id ?? (await create("exercises")).id
  return assessment.assignment(classroom.id, exercise, { assignable_type: "Exercise", ...attributes, assigned_by_id: by })
}
type SessionAttributes = NonNullable<Parameters<typeof assessment.session>[2]>
/** Une session d'une question ; terminée, sans réponse enregistrée : ses médailles sont celles qu'on lui donne. */
export const session = (student: Id, exercise: Id, attributes: SessionAttributes = {}): Promise<assessment.Session> =>
  assessment.session(student.id, exercise.id, { question_count: 1, ...attributes })
export const done = (student: Id, exercise: Id, score = 100, attributes: SessionAttributes = {}): Promise<assessment.Session> =>
  session(student, exercise, {
    status: "completed",
    score_percent: score,
    answered_count: 1,
    correct_count: score < 50 ? 0 : 1,
    ...attributes,
  })
/** Une session de remédiation terminée, sur la lacune ouverte par la copie donnée. */
export async function remediation(source: assessment.Session, exercise: Id, score: number, attributes: SessionAttributes = {}) {
  const student = { id: source.student_id }
  const gap = await assessment.gap(student.id, (await create("essentials")).id, { source_session_id: source.id })
  return done(student, exercise, score, { kind: "remediation", knowledge_gap_id: gap.id, ...attributes })
}
/** La copie rendue d'un devoir. */
export const handIn = (
  student: Id,
  given: { id: number; assignable_id: number },
  score = 100,
  attributes: SessionAttributes = {},
): Promise<assessment.Session> => done(student, { id: given.assignable_id }, score, { classroom_assignment_id: given.id, ...attributes })
/** La médaille enregistrée d'une copie. */
export const medal = (on: assessment.Session, level: string, awardedAt = new Date()) =>
  assessment.badge(on, level, { awarded_at: awardedAt })

/** Les requêtes d'une lecture, sans celles du cache. */
export const statementsOf = async (work: () => Promise<unknown>): Promise<string[]> =>
  (await assessment.queriesOf(work)).statements.filter((statement) => !statement.includes("solid_cache"))
export const countQueries = async (work: () => Promise<unknown>): Promise<number> => (await statementsOf(work)).length

/** L'heure du test, à l'arrêt ; l'heure réelle revient après lui. */
export function travelTo(date: Date): void {
  vi.useFakeTimers({ toFake: ["Date"], now: date })
  onTestFinished(() => void vi.useRealTimers())
}
