import { db } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import type { HqFact } from "@lnclass/domain/analytics/entities/hq-fact"
import { expect, it } from "vitest"
import { HqFactsQuery } from "#server/infrastructure/analytics/queries/hq-facts-query.ts"
import { withDatabase } from "../../support/index.ts"

withDatabase()

const AT = new Date("2026-12-10T12:00:00Z")
const WINDOW = { after: new Date("2026-12-10T10:00:00Z"), upTo: AT }
const time = (clock: string) => new Date(`2026-12-10T${clock}:00Z`)
const query = new HqFactsQuery({ idKey: Buffer.from("clé de test") })

async function world() {
  const drena = await create("drenas", { name: "Abidjan 1" })
  const school = await create("schools", { drena_id: drena.id, name: "Lycée Exemple" })
  const classroom = await create("classrooms", { school_id: school.id, name: "3e 2" })
  const teacher = await create("users", {
    role: "teacher",
    first_name: "Awa",
    last_name: "Exemple",
    contact: "0100000001",
    created_at: time("08:00"),
  })
  await create("teacher_classrooms", { teacher_id: teacher.id, classroom_id: classroom.id })
  const student = await create("users", { role: "student", first_name: "Élève", last_name: "Secret", contact: "0700000099" })
  await create("classroom_students", {
    classroom_id: classroom.id,
    student_id: student.id,
    primary: true,
    joined_via: "code",
    joined_at: new Date("2026-11-01T08:00:00Z"),
    left_at: null,
    removed_at: null,
    removed_by_id: null,
  })
  const material = await create("materials", { name: "SVT", category: "science" })
  const course = await create("courses", { material_id: material.id })
  const exercise = await create("exercises", { course_id: course.id, essential_id: null, subject_id: null })
  return { drena, school, classroom, teacher, student, exercise }
}
type World = Awaited<ReturnType<typeof world>>

const assign = ({ classroom, teacher, exercise }: World, assigned_at: Date, by = teacher.id) =>
  create("classroom_assignments", { classroom_id: classroom.id, assigned_by_id: by, assignable_id: exercise.id, assigned_at, due_on: null })
const finish = (
  { exercise }: World,
  student_id: number,
  completed_at: Date | null,
  more: Parameters<typeof create<"exercise_sessions">>[1] = {},
) =>
  create("exercise_sessions", {
    student_id,
    exercise_id: exercise.id,
    status: completed_at ? "completed" : "started",
    score_percent: completed_at ? 50 : null,
    knowledge_gap_id: null,
    started_at: time("09:00"),
    completed_at,
    ...more,
  })
async function slicesOf(from: HqFactsQuery): Promise<Map<string, HqFact>[]> {
  const slices: Map<string, HqFact>[] = []
  for await (const slice of from.state({ at: AT })) slices.push(slice)
  return slices
}
/** Les tranches réunies : une clé ne vient que dans une seule. */
async function stateOf(from: HqFactsQuery): Promise<Map<string, HqFact>> {
  const entries = (await slicesOf(from)).flatMap((slice) => [...slice])
  expect(new Set(entries.map(([key]) => key)).size).toBe(entries.length)
  return new Map(entries)
}
const ofKind = (state: Map<string, HqFact>, kind: HqFact["kind"]) => [...state.values()].filter((fact) => fact.kind === kind)

it(
  "dit l'exercice donné et la copie finie, sans jamais dire par quel élève",
  inRollback(async () => {
    const made = await world()
    await assign(made, time("10:00")) // déjà promis
    const session = await finish(made, made.student.id, time("11:30"))
    await finish(made, made.student.id, null)
    const outsider = await create("users", { role: "student" })
    await finish(made, outsider.id, time("11:00"))
    const other = await create("classrooms", { school_id: made.school.id, name: "3e 3" })
    const assignment = await assign({ ...made, classroom: other }, time("11:00"))
    const admin = await create("users", { role: "team" })
    await assign({ ...made, classroom: await create("classrooms", { school_id: made.school.id }) }, time("11:10"), admin.id)

    const facts = await query.events(WINDOW)
    const school = { id: made.school.public_id, name: "Lycée Exemple", drena: { id: made.drena.public_id, name: "Abidjan 1" } }
    expect(facts).toEqual([
      {
        id: expect.any(String),
        at: time("11:00"),
        kind: "assignment_created",
        classroom: { id: other.public_id, name: "3e 3", school },
        teacher: { id: made.teacher.public_id, name: "Awa Exemple", contact: "0100000001" },
        material: "SVT",
      },
      {
        id: expect.stringMatching(/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-8[\da-f]{3}-[\da-f]{12}$/),
        at: time("11:30"),
        kind: "exercise_completed",
        classroom: { id: made.classroom.public_id, name: "3e 2", school },
        material: "SVT",
      },
    ])
    expect(await query.events(WINDOW)).toEqual(facts)
    const text = JSON.stringify([facts, [...(await stateOf(query))]])
    for (const hidden of ["Secret", "0700000099", made.student.public_id, session.public_id, assignment.public_id])
      expect(text).not.toContain(hidden)
  }),
)

it(
  "suit une copie faite hors connexion à sa réception, et la compte pour la classe du devoir",
  inRollback(async () => {
    const made = await world()
    const other = await create("classrooms", { school_id: made.school.id })
    const assignment = await assign({ ...made, classroom: other }, new Date("2026-12-01T08:00:00Z"))
    const finishedOn = new Date("2026-12-02T18:00:00Z")
    await finish(made, made.student.id, finishedOn, {
      received_at: time("11:00"),
      created_at: time("11:00"),
      classroom_assignment_id: assignment.id,
    })
    await finish(made, made.student.id, time("10:30"), { received_at: time("12:30"), created_at: time("12:30") })
    expect(await query.events(WINDOW)).toMatchObject([{ kind: "exercise_completed", at: finishedOn, classroom: { id: other.public_id } }])
  }),
)

it(
  "compte la copie dans la classe où était l'élève, même s'il en est parti depuis",
  inRollback(async () => {
    const made = await world()
    await finish(made, made.student.id, time("10:30"))
    await db()
      .updateTable("classroom_students")
      .set({ left_at: time("11:00") })
      .where("student_id", "=", made.student.id)
      .execute()
    const next = await create("classrooms", { school_id: made.school.id })
    await create("classroom_students", {
      classroom_id: next.id,
      student_id: made.student.id,
      primary: true,
      joined_via: "code",
      joined_at: time("11:00"),
      left_at: null,
      removed_at: null,
      removed_by_id: null,
    })
    await finish(made, made.student.id, time("11:30"))
    const facts = await query.events(WINDOW)
    expect(facts).toMatchObject([{ classroom: { id: made.classroom.public_id } }, { classroom: { id: next.public_id } }])
  }),
)

it(
  "ramène un nom vide ou trop long dans les limites du contrat",
  inRollback(async () => {
    await create("school_holidays", { starts_on: "2026-12-20", ends_on: "2026-12-21", label: "🎄".repeat(60) })
    const [holidays] = ofKind(await stateOf(query), "holidays_set")
    expect(holidays).toMatchObject({ holidays: [{ label: "🎄".repeat(30) }] })
  }),
)

it(
  "donne l'état des classes, des jours et des congés",
  inRollback(async () => {
    const made = await world()
    const silent = await create("users", { role: "teacher" })
    await create("teacher_classrooms", { teacher_id: silent.id, classroom_id: made.classroom.id })
    for (const weekday of [3, 1, 6])
      await create("classroom_session_days", {
        teacher_id: made.teacher.id,
        classroom_id: made.classroom.id,
        weekday,
        created_at: time("09:15"),
      })
    const closed = await create("schools", { drena_id: made.drena.id, status: "inactive" })
    const inClosed = await create("classrooms", { school_id: closed.id })
    const old = { school_id: made.school.id, status: "archived", archived_at: new Date("2026-09-01T00:00:00Z") }
    const forgotten = await create("classrooms", old)
    const recent = await create("classrooms", { ...old, archived_at: new Date("2026-12-01T00:00:00Z") })
    await create("school_holidays", { starts_on: "2026-12-20", ends_on: "2027-01-04", label: "Congés de Noël" })
    await create("school_holidays", { starts_on: "2026-07-01", ends_on: "2026-09-10", label: "Grandes vacances" })
    const erased = await create("users", { role: "teacher", contact: null, anonymized_at: new Date("2026-09-01T00:00:00Z") }) // jamais oublié

    const state = await stateOf(query)
    expect(state.get(`classroom:${made.classroom.public_id}`)).toMatchObject({ at: AT, active: true, students: 1, teachers: [{}, {}] })
    expect(state.get(`classroom:${inClosed.public_id}`)).toMatchObject({ active: false })
    expect(state.get(`classroom:${recent.public_id}`)).toMatchObject({ active: false })
    expect(state.has(`classroom:${forgotten.public_id}`)).toBe(false)
    expect(ofKind(state, "session_days_set")).toMatchObject([
      { at: time("09:15"), teacher: { id: made.teacher.public_id }, weekdays: [1, 3] }, // le samedi ne se lit plus
      { at: AT, teacher: { id: silent.public_id }, weekdays: [] },
    ])
    expect(ofKind(state, "holidays_set")).toMatchObject([
      { holidays: [{ starts_on: "2026-12-20", ends_on: "2027-01-04", label: "Congés de Noël" }] },
    ])
    expect(ofKind(state, "teacher_erased")).toMatchObject([{ teacher: { id: erased.public_id } }])
  }),
)

it(
  "donne tout enseignant inscrit, même sans classe, avec ses établissements",
  inRollback(async () => {
    const { drena, school, teacher } = await world()
    const teachers = { role: "teacher", last_name: "Exemple" }
    const newcomer = await create("users", { ...teachers, first_name: "Koffi", contact: "0100000002", created_at: time("08:30") })
    const attached = await create("users", { ...teachers, first_name: "Mariam", contact: "0100000003", created_at: time("12:01") })
    const other = await create("schools", { drena_id: drena.id, name: "Collège Exemple" })
    for (const [school_id, primary, clock] of [
      [school.id, false, "08:00"],
      [other.id, true, "09:00"],
    ] as const)
      await create("teacher_schools", { teacher_id: attached.id, school_id, primary, created_at: time(clock) })
    const everywhere = await create("users", teachers)
    for (let count = 0; count < 21; count += 1) {
      const { id } = await create("schools", { drena_id: drena.id })
      await create("teacher_schools", { teacher_id: everywhere.id, school_id: id })
    }
    const erased = await create("users", { role: "teacher", contact: null, anonymized_at: time("08:00") })
    await create("teacher_schools", { teacher_id: erased.id, school_id: school.id })
    for (const role of ["team", "school_admin"]) await create("users", { role })

    const state = await stateOf(query)
    expect(ofKind(state, "teacher_saved")).toHaveLength(4)
    expect(state.get(`teacher:${everywhere.public_id}`)).toMatchObject({ schools: Array(20).fill({}) })
    const place = { drena: { id: drena.public_id, name: "Abidjan 1" } }
    const expected = [
      [teacher, "Awa Exemple", "0100000001", teacher.created_at, []],
      [newcomer, "Koffi Exemple", "0100000002", time("08:30"), []],
      [
        attached,
        "Mariam Exemple",
        "0100000003",
        AT, // l'horloge de la base avance : jamais une date à venir
        [
          { id: other.public_id, name: "Collège Exemple", ...place },
          { id: school.public_id, name: "Lycée Exemple", ...place },
        ],
      ],
    ] as const
    for (const [{ public_id }, name, contact, joined_at, schools] of expected)
      expect(state.get(`teacher:${public_id}`)).toEqual({
        id: expect.any(String),
        at: AT,
        kind: "teacher_saved",
        teacher: { id: public_id, name, contact },
        joined_at,
        schools,
      })
    expect(ofKind(state, "teacher_erased")).toMatchObject([{ teacher: { id: erased.public_id } }])
  }),
)

it(
  "lit l'état par tranches de classes puis d'enseignants, sans rien changer à ce qu'il dit",
  inRollback(async () => {
    const made = await world()
    for (const name of ["3e 3", "3e 4"]) {
      const classroom = await create("classrooms", { school_id: made.school.id, name })
      await create("teacher_classrooms", { teacher_id: made.teacher.id, classroom_id: classroom.id })
    }
    const colleague = await create("users", { role: "teacher" })
    await create("teacher_schools", { teacher_id: colleague.id, school_id: made.school.id })
    const sliced = new HqFactsQuery({ idKey: Buffer.from("clé de test"), slice: 1 })
    expect((await slicesOf(sliced)).map(({ size }) => size)).toEqual([2, 2, 2, 1, 1, 1])
    const content = (state: Map<string, HqFact>) => [...state].map(([key, fact]) => [key, { ...fact, id: null }])
    expect(content(await stateOf(sliced))).toEqual(content(await stateOf(query)))
  }),
)
