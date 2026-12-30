import { db } from "@lnclass/db"
import { create, inRollback, useTestDatabase } from "@lnclass/db/testing"
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { ClassAdoptionQuery, type Steps } from "#server/infrastructure/classroom/queries/class-adoption-query.ts"

let database: Awaited<ReturnType<typeof useTestDatabase>>
beforeAll(async () => {
  database = await useTestDatabase()
})
afterAll(async () => {
  vi.useRealTimers()
  await database.drop()
})
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOW })
})

const NOW = new Date("2026-11-16T12:00:00Z")
const ago = (days: number) => new Date(NOW.getTime() - days * 86_400_000)
const result = () => new ClassAdoptionQuery().call({ today: "2026-11-16" })
const steps = ({ e1, blocked, e2, e3, e4, e5, e6 }: Steps) => [e1, blocked, e2, e3, e4, e5, e6]
const total = async () => steps((await result()).total)
const anonymize = (id: number) => db().updateTable("users").set({ anonymized_at: NOW }).where("id", "=", id).execute()
const classroom = (attributes: object = {}) => create("classrooms", attributes)

async function student(classroomId: number, attributes: object = {}) {
  const row = await create("classroom_students", { classroom_id: classroomId, primary: true, ...attributes })
  return row.student_id
}

async function classroomWith(count: number, sessions = 0, startedAt = NOW) {
  const row = await classroom()
  for (let index = 0; index < count; index++) {
    const student_id = await student(row.id)
    if (index < sessions) await create("exercise_sessions", { student_id, started_at: startedAt })
  }
  return row
}

/** Comme la fabrique Ruby : l'établissement principal est celui donné, sinon celui de la première classe. */
async function teacher(
  input: { schoolId?: number | null; classrooms?: { id: number; school_id: number }[]; via?: string; at?: Date } = {},
) {
  const { classrooms = [], via = "standard", at = NOW } = input
  const { id } = await create("users", { role: "teacher", created_at: at })
  await create("teacher_profiles", { user_id: id, joined_via: via })
  const schoolId = input.schoolId === undefined ? (classrooms[0]?.school_id ?? (await create("schools")).id) : input.schoolId
  if (schoolId !== null) await create("teacher_schools", { teacher_id: id, school_id: schoolId, primary: true })
  for (const { id: classroom_id } of classrooms) await create("teacher_classrooms", { teacher_id: id, classroom_id })
  return id
}
const assign = (teacherId: number, classroomId: number) =>
  create("classroom_assignments", { assigned_by_id: teacherId, classroom_id: classroomId })
const interaction = (attributes: object) => create("crm_interactions", { kind: "call", outcome: "neutral", ...attributes })

describe("ClassAdoptionQuery", () => {
  it(
    "chaque étage de l'entonnoir : inscrit, classe ouverte, cochée, peuplée, devoir, adoptée",
    inRollback(async () => {
      await teacher()
      await teacher({ classrooms: [await classroomWith(0)] })
      const adopted = await classroomWith(5, 5)
      await assign(await teacher({ classrooms: [adopted] }), adopted.id)

      expect(await total()).toEqual([3, 1, 2, 2, 1, 1, 1])
    }),
  )

  it(
    "quatre élèves qui travaillent ne font pas une classe adoptée, cinq sans exercice non plus",
    inRollback(async () => {
      await teacher({ classrooms: [await classroomWith(4, 4)] })
      await teacher({ classrooms: [await classroomWith(5)] })
      expect((await result()).total).toMatchObject({ e4: 2, e6: 0 })
    }),
  )

  it(
    "un enseignant sans établissement principal n'est pas inscrit",
    inRollback(async () => {
      await teacher({ schoolId: null })
      expect((await result()).total.e1).toBe(0)
    }),
  )

  it(
    "une classe de l'année passée ou archivée ne compte pas : inscrit mais pas coché",
    inRollback(async () => {
      const { id: school_id } = await create("schools")
      const old = await classroom({ school_id, school_year: "2025-2026" })
      await teacher({ classrooms: [old, await classroom({ school_id, status: "archived" })] })
      expect(await total()).toEqual([1, 1, 0, 0, 0, 0, 0])
    }),
  )

  it(
    "l'établissement principal compte, pas un établissement secondaire",
    inRollback(async () => {
      const { school_id } = await classroom()
      await create("teacher_schools", { teacher_id: await teacher(), school_id, primary: false })
      expect((await total()).slice(0, 3)).toEqual([1, 1, 0])
    }),
  )

  it(
    "les comptes anonymisés sont exclus, enseignant et élève ; l'élève d'un enseignant anonymisé reste compté, sans enseignant",
    inRollback(async () => {
      await anonymize(await teacher({ classrooms: [await classroomWith(1)] }))
      const kept = await classroom()
      await teacher({ classrooms: [kept] })
      await anonymize(await student(kept.id))

      const data = await result()
      expect(steps(data.total)).toEqual([1, 0, 1, 1, 0, 0, 0])
      expect(data.students).toEqual({ with_teacher: {}, without_teacher: { standard: 1 } })
      expect(data.medianStudents).toBeNull()
    }),
  )

  it(
    "un élève parti ou dont c'est une classe secondaire ne compte pas dans le peuplement",
    inRollback(async () => {
      const row = await classroom()
      await teacher({ classrooms: [row] })
      await student(row.id, { left_at: NOW })
      await student(row.id, { primary: false, joined_via: "code" })

      const data = await result()
      expect(data.total.e4).toBe(0)
      expect(data.students.with_teacher).toEqual({})
    }),
  )

  it(
    "par voie et par mois d'inscription",
    inRollback(async () => {
      await teacher({ via: "direction", at: new Date("2026-10-03T00:00:00Z") })
      await teacher({ via: "code", at: new Date("2026-11-02T00:00:00Z"), classrooms: [await classroomWith(1)] })
      await teacher({ via: "code", at: new Date("2026-11-09T00:00:00Z") })

      const { byMonth, byChannel } = await result()
      const months = Object.entries(byMonth).map(([month, row]) => [month, steps(row)])
      expect(months).toEqual([
        ["2026-10", [1, 1, 0, 0, 0, 0, 0]],
        ["2026-11", [2, 1, 1, 1, 1, 0, 0]],
      ])
      expect([byChannel.code?.e1, byChannel.direction?.e1, byChannel.team?.e1]).toEqual([2, 1, 0])
    }),
  )

  it(
    "l'indice sépare les classes vides avec ou sans devoir",
    inRollback(async () => {
      const [empty, populated] = [await classroomWith(0), await classroomWith(2)]
      await assign(await teacher({ classrooms: [empty] }), empty.id)
      await teacher({ classrooms: [await classroomWith(0)] })
      await assign(await teacher({ classrooms: [populated] }), populated.id)
      expect(await result()).toMatchObject({ emptyWithAssignment: 1, emptyWithoutAssignment: 1 })
    }),
  )

  it(
    "un devoir donné à une autre classe que la classe vide cochée n'est pas un devoir à une classe vide",
    inRollback(async () => {
      await assign(await teacher({ classrooms: [await classroomWith(0)] }), (await classroom()).id)
      expect(await result()).toMatchObject({ emptyWithAssignment: 0, emptyWithoutAssignment: 1, total: { e5: 1 } })
    }),
  )

  it(
    "les élèves selon que la classe a un enseignant, par voie",
    inRollback(async () => {
      const [alone, ticked, gone] = [await classroom(), await classroom(), await classroom()]
      await student(alone.id)
      await teacher({ classrooms: [ticked] })
      for (const joined_via of ["code", "code", "link"]) await student(ticked.id, { joined_via })
      await anonymize(await teacher({ classrooms: [gone] }))
      await student(gone.id, { joined_via: "link" })

      expect((await result()).students).toEqual({ with_teacher: { code: 2, link: 1 }, without_teacher: { standard: 1, link: 1 } })
    }),
  )

  it(
    "la médiane porte sur les classes cochées et peuplées",
    inRollback(async () => {
      await teacher({ classrooms: [await classroomWith(2), await classroomWith(5), await classroomWith(0)] })
      await classroomWith(9)
      expect((await result()).medianStudents).toBe(3.5)
    }),
  )

  it(
    "les établissements du CRM par étape saisie, croisés avec l'usage réel",
    inRollback(async () => {
      const author_id = (await create("users", { role: "team" })).id
      const { id: school_id } = await create("schools")
      await create("crm_accounts", { school_id, stage: "demo_done", stage_changed_at: NOW })
      await interaction({ school_id, author_id, occurred_at: ago(2), outcome: "positive" })
      await interaction({ school_id, author_id, occurred_at: ago(40), kind: "visit" })
      await student((await classroom({ school_id })).id)
      await teacher({ schoolId: school_id })
      await classroom()
      await create("schools", { status: "inactive" })

      const data = await result()
      expect(data.crmStages.map((row) => row.stage)).toEqual(["prospect", "demo_done", "subscribed", "lost"])
      expect(data.crmStages.map((row) => Object.values(row).slice(1))).toEqual([
        [1, 0, 0, 1, 0],
        [1, 1, 1, 1, 1],
        [0, 0, 0, 0, 0],
        [0, 0, 0, 0, 0],
      ])
      expect(data.crmInteractions30d).toBe(1)
      expect(data.verdictCounters.crmSchoolsWithInteraction).toBe(1)
    }),
  )

  it(
    "les compteurs du verdict reprennent l'entonnoir total et les indices",
    inRollback(async () => {
      await teacher({ classrooms: [await classroomWith(2)] })
      expect((await result()).verdictCounters).toEqual({
        e1: 1,
        blocked: 0,
        e2: 1,
        e3: 1,
        e4: 1,
        e5: 0,
        e6: 0,
        emptyWithAssignment: 0,
        emptyWithoutAssignment: 0,
        crmSchoolsWithInteraction: 0,
        medianStudentsPerPopulatedClass: 2,
      })
    }),
  )

  it(
    "un enseignant qui coche une classe d'un autre établissement n'est pas bloqué",
    inRollback(async () => {
      await teacher({ schoolId: (await create("schools")).id, classrooms: [await classroom()] })
      expect((await total()).slice(0, 4)).toEqual([1, 0, 1, 1])
    }),
  )

  it(
    "les exercices d'une année scolaire passée ne font pas une classe adoptée",
    inRollback(async () => {
      await teacher({ classrooms: [await classroomWith(5, 5, new Date("2026-08-31T23:00:00Z"))] })
      expect((await result()).total).toMatchObject({ e4: 1, e6: 0 })
    }),
  )

  it(
    "le CRM compte les brouillons, pas les établissements inactifs",
    inRollback(async () => {
      await interaction({ school_id: (await create("schools", { status: "draft" })).id, occurred_at: ago(1) })
      await create("schools", { status: "inactive" })
      const [prospect] = (await result()).crmStages
      expect(Object.values(prospect ?? {}).slice(1, 3)).toEqual([1, 1])
    }),
  )

  it(
    "la classe cochée par un compte qui n'est pas enseignant n'a pas d'enseignant",
    inRollback(async () => {
      const row = await classroom()
      await student(row.id, { joined_via: "code" })
      await create("teacher_classrooms", { classroom_id: row.id, teacher_id: (await create("users", { role: "school_admin" })).id })

      const data = await result()
      expect(data.students.without_teacher).toEqual({ code: 1 })
      expect(data.medianStudents).toBeNull()
    }),
  )

  it(
    "les échanges notés dans le futur ne comptent pas dans les 30 jours",
    inRollback(async () => {
      await interaction({ school_id: (await create("schools")).id, occurred_at: ago(-1 / 24) })
      expect((await result()).crmInteractions30d).toBe(0)
    }),
  )

  it(
    "une base vide rend des zéros",
    inRollback(async () => {
      const data = await result()
      expect(steps(data.total)).toEqual([0, 0, 0, 0, 0, 0, 0])
      expect(data.byMonth).toEqual({})
      expect(data.crmInteractions30d).toBe(0)
      expect(Object.values(data.crmStages[0] ?? {}).slice(1)).toEqual([0, 0, 0, 0, 0])
    }),
  )
})
