import { type AnalyticsEventsTable, type ClassroomAssignmentsTable, db, jsonb, type UsersTable } from "@lnclass/db"
import { create, inRollback, nextNumber } from "@lnclass/db/testing"
import { Actor } from "@lnclass/domain/identity/entities/actor"
import { addDays, type CalendarDate, startOfDay, toCalendarDate } from "@lnclass/domain/shared/calendar-date"
import type { Insertable } from "kysely"
import { beforeEach, it, vi } from "vitest"
import { assignment, DAY, database, join } from "../../assessment/queries/support.ts"
import * as catalog from "../../catalog/queries/support.ts"

export { DAY, database, join }
export const HOUR = 3_600_000
type Id = { id: number }

/** La base vide du fichier, l'heure figée avant chaque cas (que le cas peut avancer). */
export function databaseAt(now: string): void {
  database()
  beforeEach(() => clock(now))
}
export const clock = (now: string): void => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(now) })
}

/** Un cas, défait à la fin. */
export const test = (title: string, work: () => Promise<void>): void => it(title, inRollback(work))

export const ago = (days: number, hours = 0): Date => new Date(Date.now() - days * DAY - hours * HOUR)
export const day = (offset: number): CalendarDate => addDays(toCalendarDate(new Date()), offset)
/** L'heure donnée d'un jour d'Abidjan (UTC). */
export const on = (date: CalendarDate, hour = 12): Date => new Date(startOfDay(date).getTime() + hour * HOUR)

export const actorOf = ({ id }: Id, role = "student", schoolId: number | null = null): Actor => new Actor({ userId: id, role, schoolId })

/** Le nom court est unique : le préfixe évite ceux que `create` donne aux matières qu'il ajoute lui-même. */
export const createMaterial = (name = `Matière ${nextNumber()}`, given: Parameters<typeof catalog.createMaterial>[1] = {}) =>
  catalog.createMaterial(name, { shortname: `MAT${nextNumber()}`, ...given })
export const createCourse = async (given: Parameters<typeof catalog.createCourse>[0] = {}) =>
  catalog.createCourse({ ...given, material: given.material ?? (await createMaterial()) })

type AssignInput = Partial<Insertable<ClassroomAssignmentsTable>> & { due_on?: CalendarDate | null }
/** Une échéance est de 1 à 7 jours après l'assignation (contrainte de la base) : par défaut, assigné la veille. */
export async function assign(classroom: Id, exercise: Id, attributes: AssignInput = {}) {
  const { due_on: due = null } = attributes
  const archived = attributes.status === "archived" ? { archived_by_id: (await create("users", { role: "teacher" })).id } : {}
  return assignment(classroom.id, exercise.id, {
    assignable_type: "Exercise",
    ...(due ? { assigned_at: on(addDays(due, -1), 8) } : {}),
    ...archived,
    ...attributes,
  })
}

type TeacherInput = Partial<Insertable<UsersTable>> & { school: Id; materials?: Id[]; classrooms?: Id[]; onboarded?: boolean }
/** Un enseignant inscrit : son profil, son établissement, ses matières dans l'ordre et ses classes. */
export async function teacherOf({ school, materials = [], classrooms = [], onboarded = true, ...user }: TeacherInput) {
  const teacher = await create("users", { role: "teacher", ...user })
  await create("teacher_profiles", { user_id: teacher.id, onboarding_completed_at: onboarded ? new Date() : null })
  await create("teacher_schools", { teacher_id: teacher.id, school_id: school.id, primary: true })
  await setMaterials(teacher, school, materials)
  await declare(teacher, ...classrooms)
  return teacher
}

export async function declare(teacher: Id, ...classrooms: Id[]): Promise<void> {
  for (const classroom of classrooms) await create("teacher_classrooms", { teacher_id: teacher.id, classroom_id: classroom.id })
}

export async function setMaterials(teacher: Id, school: Id, materials: Id[]): Promise<void> {
  await db().deleteFrom("teacher_school_materials").where("teacher_id", "=", teacher.id).where("school_id", "=", school.id).execute()
  for (const material of materials)
    await create("teacher_school_materials", { teacher_id: teacher.id, school_id: school.id, material_id: material.id })
}

type EventInput = Partial<Omit<Insertable<AnalyticsEventsTable>, "properties">> & { properties?: Record<string, unknown>; on: CalendarDate }
export const logEvent = (name: string, { on: date, properties = {}, ...attributes }: EventInput) =>
  create("analytics_events", { name, occurred_at: on(date), occurred_on: date, properties: jsonb(properties), ...attributes })
