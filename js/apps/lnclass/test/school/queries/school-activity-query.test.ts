import { create } from "@lnclass/db/testing"
import { describe, expect, it } from "vitest"
import { SchoolActivityQuery } from "#server/infrastructure/school/queries/school-activity-query.ts"
import * as support from "./support.ts"
import { countQueries, database, type Id, inRollback, level, school, student, YEAR } from "./support.ts"

database()

const NOW = new Date("2026-10-04T11:00:00Z")
const hoursAgo = (hours: number) => support.hoursAgo(hours, NOW)
const daysAgo = (days: number) => support.daysAgo(days, NOW)

type Room = Awaited<ReturnType<typeof support.classroom>>
type Attributes = NonNullable<Parameters<typeof student>[0]>
const joined = (classroom: Room, joinedAt: Date, attributes: Attributes = {}) => student({ classroom, joinedAt, ...attributes })

async function setup() {
  const here = await school({ name: "Lycée moderne de Cocody" })
  const classroom = async (name: string, attributes: Parameters<typeof support.classroom>[0] = {}) =>
    support.classroom({ school_id: here.id, name, school_year: YEAR, ...attributes })
  const teacher = (at: Date, attributes: Attributes & { school?: Id } = {}) =>
    support.teacher({ school: here, at, gender: "male", first_name: "Yao", last_name: "Kouassi", ...attributes })
  const kouassi = await teacher(daysAgo(90))
  const given = async (room: Room, at: Date, options: { by?: Id; title?: string; status?: string } = {}) => {
    const { by = kouassi, title = "Exercice", status = "active" } = options
    const { id } = await create("exercises", { title })
    return support.assignment(room, { assigned_by_id: by.id, assignable_id: id, assigned_at: at, status })
  }
  const events = (of: Id = here) => new SchoolActivityQuery().call({ schoolId: of.id, now: NOW })
  const troisieme = await classroom("3ème 2", { level_id: (await level("3ème")).id })
  return { here, classroom, teacher, given, events, troisieme, sixieme: await classroom("6ème 1") }
}
const kinds = (events: { kind: string }[]) => events.map(({ kind }) => kind)
const dates = (events: { at: Date }[]) => events.map(({ at }) => at)

const NOTHING = {
  teacherGender: null,
  teacherLastName: null,
  teacherAnonymized: null,
  studentFirstName: null,
  studentLastInitial: null,
  exerciseTitle: null,
  classroomName: null,
  classroomPublicId: null,
}
const ALL_KINDS = ["assignment", "student_joined", "teacher_joined"]

describe("SchoolActivityQuery", () => {
  it(
    "un devoir, l'arrivée d'un élève et celle d'un enseignant, du plus récent au plus ancien",
    inRollback(async () => {
      const { troisieme, sixieme, given, teacher, events } = await setup()
      await given(troisieme, hoursAgo(2), { title: "Les fractions" })
      await joined(sixieme, daysAgo(1), { first_name: "Awa", last_name: "Koné" })
      await teacher(daysAgo(5), { gender: "female", last_name: "Traoré" })
      expect(await events()).toEqual([
        {
          ...NOTHING,
          kind: "assignment",
          at: hoursAgo(2),
          teacherGender: "male",
          teacherLastName: "Kouassi",
          teacherAnonymized: false,
          exerciseTitle: "Les fractions",
          classroomName: "3ème 2",
          classroomPublicId: troisieme.public_id,
        },
        {
          ...NOTHING,
          kind: "student_joined",
          at: daysAgo(1),
          studentFirstName: "Awa",
          studentLastInitial: "K",
          classroomName: "6ème 1",
          classroomPublicId: sixieme.public_id,
        },
        {
          ...NOTHING,
          kind: "teacher_joined",
          at: daysAgo(5),
          teacherGender: "female",
          teacherLastName: "Traoré",
          teacherAnonymized: false,
        },
      ])
    }),
  )

  it(
    "les types se mêlent par date, le plus récent d'abord",
    inRollback(async () => {
      const { troisieme, sixieme, given, teacher, events } = await setup()
      await given(troisieme, hoursAgo(3))
      await joined(sixieme, hoursAgo(1))
      await teacher(hoursAgo(4))
      await given(troisieme, hoursAgo(2))
      const found = await events()
      expect(kinds(found)).toEqual(["student_joined", "assignment", "assignment", "teacher_joined"])
      expect(dates(found)).toEqual([1, 2, 3, 4].map(hoursAgo))
    }),
  )

  it(
    "l'initiale du nom est une majuscule",
    inRollback(async () => {
      const { sixieme, events } = await setup()
      await joined(sixieme, hoursAgo(1), { first_name: "Éric", last_name: "été" })
      expect((await events()).map((event) => [event.studentFirstName, event.studentLastInitial])).toEqual([["Éric", "É"]])
    }),
  )

  it(
    "les 10 plus récents au plus, tous types mêlés",
    inRollback(async () => {
      const { troisieme, sixieme, given, teacher, events } = await setup()
      for (let hour = 1; hour <= 12; hour++) {
        if (hour % 3 === 1) await given(troisieme, hoursAgo(hour))
        else if (hour % 3 === 2) await joined(sixieme, hoursAgo(hour))
        else await teacher(hoursAgo(hour))
      }
      const found = await events()
      expect(dates(found)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(hoursAgo))
      expect(kinds(found)).toEqual([...ALL_KINDS, ...ALL_KINDS, ...ALL_KINDS, "assignment"])
    }),
  )

  it(
    "un type seul garde ses 10 plus récents",
    inRollback(async () => {
      const { given, teacher, events } = await setup()
      const [assignments, arrivals, teachers] = [await school(), await school(), await school()]
      const [givenIn, joinedIn] = [
        await support.classroom({ school_id: assignments.id, school_year: YEAR }),
        await support.classroom({ school_id: arrivals.id, school_year: YEAR }),
      ]
      const adds: [Id, (at: Date) => Promise<unknown>][] = [
        [assignments, (at) => given(givenIn, at)],
        [arrivals, (at) => joined(joinedIn, at)],
        [teachers, (at) => teacher(at, { school: teachers })],
      ]
      for (const [of, add] of adds) {
        for (const hour of [11, 2, 7, 1, 10, 4, 9, 3, 8, 5, 6]) await add(hoursAgo(hour))
        expect(dates(await events(of))).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(hoursAgo))
      }
    }),
  )

  it(
    "la fenêtre tient les 30 derniers jours, bornes comprises, sans le futur",
    inRollback(async () => {
      const { troisieme, sixieme, given, teacher, events } = await setup()
      for (const at of [daysAgo(30), daysAgo(31), new Date(NOW.getTime() + 60_000)]) {
        await given(troisieme, at)
        await joined(sixieme, at)
        await teacher(at)
      }
      const found = await events()
      expect(dates(found)).toEqual([daysAgo(30), daysAgo(30), daysAgo(30)])
      expect(kinds(found).sort()).toEqual(ALL_KINDS)
    }),
  )

  it(
    "rien d'un autre établissement",
    inRollback(async () => {
      const { given, teacher, events } = await setup()
      const other = await school()
      const room = await support.classroom({ school_id: other.id, school_year: YEAR })
      await given(room, hoursAgo(1), { by: await teacher(daysAgo(90), { school: other }) })
      await joined(room, hoursAgo(1))
      await teacher(hoursAgo(1), { school: other })
      expect(await events()).toEqual([])
      expect(kinds(await events(other)).sort()).toEqual(ALL_KINDS)
    }),
  )

  it(
    "ni classe archivée, ni autre année ; l'année est celle de l'instant, sauf si elle est donnée",
    inRollback(async () => {
      const { here, classroom, given, events } = await setup()
      const past = await classroom("3ème 4", { school_year: "2025-2026" })
      for (const room of [await classroom("3ème 3", { status: "archived" }), past]) {
        await given(room, hoursAgo(1))
        await joined(room, hoursAgo(1))
      }
      expect(await events()).toEqual([])
      const found = await new SchoolActivityQuery().call({ schoolId: here.id, now: NOW, schoolYear: "2025-2026" })
      expect(found.map((event) => event.classroomPublicId)).toEqual([past.public_id, past.public_id])
    }),
  )

  it(
    "l'arrivée d'un élève anonymisé disparaît",
    inRollback(async () => {
      const { sixieme, events } = await setup()
      await joined(sixieme, hoursAgo(1), { anonymized_at: NOW })
      expect(await events()).toEqual([])
    }),
  )

  it(
    "les devoirs d'un enseignant anonymisé restent, sans genre ni nom ; son arrivée disparaît",
    inRollback(async () => {
      const { troisieme, given, teacher, events } = await setup()
      const by = await teacher(daysAgo(1), { anonymized_at: NOW })
      await given(troisieme, hoursAgo(1), { by, title: "Les fractions" })
      expect(await events()).toEqual([
        {
          ...NOTHING,
          kind: "assignment",
          at: hoursAgo(1),
          teacherAnonymized: true,
          exerciseTitle: "Les fractions",
          classroomName: "3ème 2",
          classroomPublicId: troisieme.public_id,
        },
      ])
    }),
  )

  it(
    "un devoir archivé a bien été donné",
    inRollback(async () => {
      const { troisieme, given, events } = await setup()
      await given(troisieme, hoursAgo(1), { status: "archived" })
      expect(kinds(await events())).toEqual(["assignment"])
    }),
  )

  it(
    "quatre requêtes au plus, quel que soit le volume",
    inRollback(async () => {
      const { troisieme, sixieme, given, teacher, events } = await setup()
      for (let index = 1; index <= 12; index++) {
        await given(troisieme, hoursAgo(index))
        await joined(sixieme, hoursAgo(index))
        await teacher(daysAgo(index))
      }
      expect(await countQueries(events)).toBeLessThanOrEqual(4)
      expect(await events()).toHaveLength(10)
    }),
  )
})
