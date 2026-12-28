import { AdoptionWindow } from "@lnclass/domain/school/entities/adoption-window"
import { toCalendarDate } from "@lnclass/domain/shared/calendar-date"
import { beforeEach, describe, expect, it } from "vitest"
import { DirectionHomeQuery } from "#server/infrastructure/school/queries/direction-home-query.ts"
import { DirectionWindowQuery } from "#server/infrastructure/school/queries/direction-window-query.ts"
import { SchoolTeachersQuery } from "#server/infrastructure/school/queries/school-teachers-query.ts"
import { type Cache, databaseCache, nullCache } from "#server/infrastructure/shared/cache.ts"
import * as support from "./support.ts"
import {
  attach,
  countQueries,
  create,
  currentYear,
  database,
  type Id,
  inRollback,
  join,
  leave,
  level,
  material,
  school,
  series,
  statementsOf,
  student,
  travelTo,
  update,
} from "./support.ts"

database()

const NOON = new Date("2026-12-09T12:00:00Z")
const daysAgo = (days: number) => support.daysAgo(days, NOON)
const later = (seconds: number) => new Date(NOON.getTime() + seconds * 1000)
beforeEach(() => travelTo(NOON))

type Room = Awaited<ReturnType<typeof support.classroom>>
type RoomAttributes = Parameters<typeof support.classroom>[0]

async function setup() {
  const here = await school({ name: "Lycée Moderne de Cocody", school_type: "private" })
  const levels = {
    sixth: await level("6ème", 1),
    fifth: await level("5ème", 2),
    third: await level("3ème", 4),
    final: await level("Tle", 7),
  }
  const yao = await support.teacher({ school: here, first_name: "Yao", last_name: "Kouassi" })
  const exercise = await create("exercises")
  // Les définitions se lisent en direct ; le cache de 5 minutes a ses propres tests, plus bas.
  const home = (of: Id = here, cache: Cache = nullCache) => new DirectionHomeQuery({ cache }).call({ schoolId: of.id })
  const teacher = (first_name: string, attributes: Parameters<typeof support.teacher>[0] = {}) =>
    support.teacher({ school: here, first_name, ...attributes })
  /** Une classe, d'abord sans enseignant. */
  const bare = (name: string, on: Id = levels.third, attributes: RoomAttributes = {}) =>
    support.classroom({ school_id: here.id, level_id: on.id, name, ...attributes })
  const classroom = async (name: string, on: Id = levels.third, attributes: RoomAttributes = {}) => {
    const room = await bare(name, on, attributes)
    await create("teacher_classrooms", { teacher_id: yao.id, classroom_id: room.id })
    return room
  }
  const assignment = (room: Room, days = 0) => support.assignment(room, { assigned_by_id: yao.id, assigned_at: daysAgo(days) })
  const works = (one: Id, days: number, attributes: Parameters<typeof support.done>[3] = {}) =>
    support.done(one, exercise, 50, { completed_at: daysAgo(days), ...attributes })
  const submit = (one: Id, given: Id) => works(one, 0, { classroom_assignment_id: given.id })
  /** Des élèves d'une classe ; le n-ième rend les handed[n] premiers des devoirs donnés cette semaine. */
  const fill = async (room: Room, students: number, assignments: number, handed: number[] = []) => {
    const given = []
    for (let index = 0; index < assignments; index++) given.push(await assignment(room))
    const present = []
    for (let index = 0; index < students; index++) {
      const one = await student({ classroom: room })
      for (const each of given.slice(0, handed[index] ?? 0)) await submit(one, each)
      present.push(one)
    }
    return present
  }
  return { here, levels, yao, exercise, home, teacher, bare, classroom, assignment, works, submit, fill }
}
/** Un devoir donné : l'événement du journal en fait l'adoption. */
const give = (teacher: Id, days: number, of: Id | null) =>
  create("analytics_events", {
    name: "assignment_created",
    user_id: teacher.id,
    role: "teacher",
    school_id: of?.id ?? null,
    occurred_at: daysAgo(days),
    occurred_on: toCalendarDate(daysAgo(days)),
  })

describe("DirectionHomeQuery", () => {
  it(
    "la carte nomme l'établissement, son type et l'année ; la fenêtre des 7 derniers jours finit aujourd'hui à Abidjan",
    inRollback(async () => {
      const { home } = await setup()
      expect(await home()).toMatchObject({
        schoolName: "Lycée Moderne de Cocody",
        schoolType: "private",
        schoolActive: true,
        schoolYear: currentYear(),
        window: { current: { from: "2026-12-03", to: "2026-12-09" } },
      })
    }),
  )

  it(
    "les classes : les actives de l'année de l'établissement",
    inRollback(async () => {
      const { levels, home, classroom } = await setup()
      await classroom("3ème 1")
      await classroom("6ème 1", levels.sixth)
      await classroom("3ème 9", levels.third, { status: "archived" })
      await classroom("3ème 8", levels.third, { school_year: "2020-2021" })
      await classroom("Tle D 1", levels.final, { school_id: (await school()).id })
      expect((await home()).figures.classrooms).toBe(2)
    }),
  )
})

describe("DirectionHomeQuery, adoption", () => {
  it(
    "N sur M : les enseignants de la page « Enseignants » qui ont donné un devoir dans les 7 jours",
    inRollback(async () => {
      const { here, yao, home, teacher } = await setup()
      await give(yao, 0, here)
      await give(await teacher("Awa"), 8, here)
      await teacher("Koffi")
      await teacher("Ama", { anonymized_at: new Date() })
      await support.teacher({ school: await school() })
      const { adoption } = await home()
      expect([adoption.adopted, adoption.total]).toEqual([1, 3])
      expect((await new SchoolTeachersQuery().call({ schoolId: here.id })).teachers).toHaveLength(3)
    }),
  )

  it(
    "un devoir du premier jour de la fenêtre compte, celui de la veille non",
    inRollback(async () => {
      const { here, home, teacher, bare } = await setup()
      await give(await teacher("Awa", { classrooms: [await bare("3ème 1")] }), 6, here)
      await give(await teacher("Koffi", { classrooms: [await bare("3ème 2")] }), 7, here)
      const { adoption } = await home()
      expect(adoption.adopted).toBe(1)
      expect(adoption.nudges.map((nudge) => [nudge.kind, nudge.teacher.firstName])).toEqual([
        ["inactive", "Koffi"],
        ["without_classroom", "Yao"],
      ])
    }),
  )

  it(
    "un devoir donné dans un autre établissement, ou noté sans établissement, n'est pas une adoption ici",
    inRollback(async () => {
      const { home, teacher } = await setup()
      const shared = await teacher("Awa")
      const other = await school()
      await attach(shared, other)
      await give(shared, 1, other)
      await give(shared, 0, null)
      expect((await home()).adoption.adopted).toBe(0)
    }),
  )

  it(
    "un enseignant inactif qui a une classe ici est à relancer, avec l'écart depuis son dernier devoir, le plus ancien d'abord",
    inRollback(async () => {
      const { here, yao, home, teacher, classroom, bare } = await setup()
      await classroom("3ème 1")
      await give(yao, 21, here)
      const awa = await teacher("Awa", { classrooms: [await bare("3ème 2")] })
      expect((await home()).adoption.nudges).toMatchObject([
        { kind: "inactive", teacher: { publicId: awa.public_id, classroomsCount: 1 }, gap: { unit: "never", count: null } },
        { kind: "inactive", teacher: { firstName: "Yao" }, gap: { unit: "weeks", count: 3 } },
      ])
    }),
  )

  it(
    "sans classe active de l'année ici, « sans classe », même avec une archivée",
    inRollback(async () => {
      const { levels, home, teacher, bare } = await setup()
      await teacher("Awa", { classrooms: [await bare("3ème 9", levels.third, { status: "archived" })] })
      const nudge = (await home()).adoption.nudges.find((each) => each.teacher.firstName === "Awa")
      expect(nudge).toMatchObject({ kind: "without_classroom", gap: null, teacher: { classroomsCount: 0 } })
    }),
  )

  it(
    "le geste porte les classes d'ici seulement, la matière et le jour du rattachement",
    inRollback(async () => {
      const { levels, home, teacher, classroom, bare } = await setup()
      const other = await school()
      const shared = await teacher("Awa", {
        classrooms: [await classroom("3ème 1")],
        materials: [await material("Mathématiques")],
        at: new Date("2026-10-02T00:00:00Z"),
      })
      await attach(shared, other)
      const elsewhere = await bare("Tle D 1", levels.final, { school_id: other.id })
      await create("teacher_classrooms", { teacher_id: shared.id, classroom_id: elsewhere.id })
      const nudge = (await home()).adoption.nudges.find((each) => each.teacher.firstName === "Awa")
      expect(nudge?.teacher).toMatchObject({ classroomsCount: 1, material: "Mathématiques", joinedOn: "2026-10-02" })
    }),
  )

  it(
    "un établissement sans enseignant : 0 sur 0, personne à relancer",
    inRollback(async () => {
      const { home } = await setup()
      expect((await home(await school())).adoption).toEqual({ adopted: 0, total: 0, nudges: [] })
    }),
  )
})

describe("DirectionHomeQuery, trois chiffres", () => {
  it(
    "élèves ayant travaillé : présents, un exercice terminé dans la fenêtre, une fois chacun",
    inRollback(async () => {
      const { home, classroom, works, exercise } = await setup()
      const [first, second] = [await classroom("3ème 1"), await classroom("3ème 2")]
      const both = await student({ classroom: first })
      await join(both, second, { primary: false })
      const worked = await student({ classroom: second })
      await student({ classroom: second })
      const gone = await student({ classroom: second })
      await leave(gone)
      const anonymous = await student({ classroom: second, anonymized_at: new Date() })
      for (const one of [both, both, worked, gone, anonymous]) await works(one, 2)
      await works(await student({ classroom: second }), 8)
      await support.session(await student({ classroom: second }), exercise)
      expect((await home()).figures.studentsWorked).toEqual({ done: 2, total: 5 })
    }),
  )

  it(
    "un élève inscrit dans deux établissements ne travaille que pour celui du devoir",
    inRollback(async () => {
      const { here, levels, home, classroom, bare, assignment, works } = await setup()
      const other = await school({ name: "Lycée Classique d'Abidjan" })
      const theirs = await bare("3ème B", levels.third, { school_id: other.id })
      const one = await student({ classroom: await classroom("3ème 1") })
      await join(one, theirs, { primary: false })
      await works(one, 1, { classroom_assignment_id: (await assignment(theirs, 1)).id })
      const window = AdoptionWindow.ending("2026-12-09")
      const counts = await new DirectionWindowQuery().studentsWorked({ schoolId: here.id, schoolYear: currentYear(), window })
      expect(counts).toEqual({ current: 0, previous: 0 })
      expect((await home()).figures.studentsWorked).toEqual({ done: 0, total: 1 })
      expect((await home(other)).figures.studentsWorked).toEqual({ done: 1, total: 1 })
    }),
  )

  it(
    "l'écart se dit en élèves, contre les 7 jours d'avant ; absent si personne n'avait travaillé",
    inRollback(async () => {
      const { home, classroom, works } = await setup()
      const room = await classroom("3ème 1")
      const students: Id[] = []
      for (let index = 0; index < 5; index++) students.push(await student({ classroom: room }))
      const finish = async (from: number, to: number, days: number) => {
        for (const one of students.slice(from, to)) await works(one, days)
        return (await home()).figures.workedChange
      }
      expect(await finish(0, 4, 1)).toBeNull()
      expect(await finish(0, 1, 10)).toBe(3)
      expect(await finish(1, 4, 9)).toBe(0)
      expect(await finish(4, 5, 9)).toBe(-1)
    }),
  )

  it(
    "devoirs de la fenêtre : rendus sur attendus (élèves présents × devoirs donnés)",
    inRollback(async () => {
      const { levels, home, classroom, assignment, submit, fill } = await setup()
      await fill(await classroom("3ème 1"), 2, 2, [2, 1])
      const room = await classroom("3ème 2")
      await submit(await student({ classroom: room }), await assignment(room, 8))
      const [, gone] = await fill(await classroom("6ème 1", levels.sixth), 2, 1, [1, 1])
      if (gone) await leave(gone)
      expect((await home()).figures.submitted).toEqual({ done: 4, total: 5 })
    }),
  )

  it(
    "une copie compte une fois par (devoir, élève) ; aucun devoir : 0 sur 0",
    inRollback(async () => {
      const { home, classroom, assignment, submit } = await setup()
      const room = await classroom("3ème 1")
      const one = await student({ classroom: room })
      expect((await home()).figures.submitted).toEqual({ done: 0, total: 0 })
      const given = await assignment(room)
      for (const _ of [1, 2]) await submit(one, given)
      expect((await home()).figures.submitted).toEqual({ done: 1, total: 1 })
    }),
  )
})

describe("DirectionHomeQuery, niveaux", () => {
  it(
    "une ligne par niveau qui a une classe active de l'année, par position, séries réunies",
    inRollback(async () => {
      const { levels, home, classroom } = await setup()
      for (const name of ["D", "C"]) await classroom(`Tle ${name} 1`, levels.final, { series_id: (await series(name)).id })
      await classroom("3ème 1")
      await classroom("6ème 1", levels.sixth)
      await classroom("5ème 1", levels.fifth, { status: "archived" })
      await classroom("5ème 2", levels.fifth, { school_id: (await school()).id })
      const idle = { submitted: 0, expected: 0, weakest: false }
      expect((await home()).levels).toEqual([
        { slug: "6eme", name: "6ème", classroomsCount: 1, ...idle },
        { slug: "3eme", name: "3ème", classroomsCount: 1, ...idle },
        { slug: "tle", name: "Tle", classroomsCount: 2, ...idle },
      ])
    }),
  )

  it(
    "un niveau additionne ses classes : Σ rendus sur Σ attendus, pas la moyenne des taux",
    inRollback(async () => {
      const { home, classroom, fill } = await setup()
      await fill(await classroom("3ème 1"), 2, 2, [2, 1])
      await fill(await classroom("3ème 2"), 2, 1, [1])
      await fill(await classroom("3ème 3"), 0, 3)
      await fill(await classroom("3ème 4"), 4, 0)
      expect((await home()).levels).toMatchObject([{ classroomsCount: 4, submitted: 4, expected: 6 }])
    }),
  )

  it(
    "seul le niveau le plus faible, quand deux se comparent, est signalé",
    inRollback(async () => {
      const { levels, home, classroom, fill } = await setup()
      await fill(await classroom("6ème 1", levels.sixth), 2, 1, [1, 1])
      await fill(await classroom("3ème 1"), 2, 1, [1])
      await fill(await classroom("Tle D 1", levels.final), 1, 0)
      expect((await home()).levels.map(({ slug, weakest }) => [slug, weakest])).toEqual([
        ["6eme", false],
        ["3eme", true],
        ["tle", false],
      ])
    }),
  )
})

describe("DirectionHomeQuery, alertes", () => {
  const namesOf = async (home: ReturnType<DirectionHomeQuery["call"]>, kind: string) =>
    (await home).alerts.find((alert) => alert.kind === kind)?.names

  it(
    "dans l'ordre des classes (niveau, puis nom) : sans enseignant, sans élève, sans devoir",
    inRollback(async () => {
      const { levels, home, classroom, bare, fill } = await setup()
      await fill(await bare("6ème 2", levels.sixth), 1, 0)
      await classroom("3ème 3")
      await fill(await classroom("3ème 2"), 3, 0)
      await fill(await classroom("3ème 1"), 3, 1)
      expect((await home()).alerts).toMatchObject([
        { kind: "without_teacher", names: ["6ème 2"], lead: { levelSlug: "6eme" } },
        { kind: "without_students", names: ["3ème 3"], lead: { levelSlug: "3eme" } },
        { kind: "idle_classrooms", names: ["6ème 2", "3ème 2"], lead: { levelSlug: "6eme" } },
      ])
    }),
  )

  it(
    "un devoir donné il y a 7 jours laisse la classe sans devoir ; il y a 6 jours, non",
    inRollback(async () => {
      const { home, classroom, assignment, fill } = await setup()
      for (const [name, days] of [["3ème 1"], ["3ème 2", 7], ["3ème 3", 6]] as [string, number?][]) {
        const room = await classroom(name)
        await fill(room, 1, 0)
        if (days) await assignment(room, days)
      }
      expect(await namesOf(home(), "idle_classrooms")).toEqual(["3ème 1", "3ème 2"])
    }),
  )

  it(
    "une classe au seul enseignant anonymisé, ou sans le sien, est sans enseignant",
    inRollback(async () => {
      const { home, teacher, classroom, bare, fill } = await setup()
      await fill(await classroom("3ème 1"), 1, 1)
      await fill(await bare("3ème 2"), 1, 1)
      const alone = await bare("3ème 3")
      await fill(alone, 1, 1)
      await teacher("Ama", { classrooms: [alone], anonymized_at: new Date() })
      expect(await namesOf(home(), "without_teacher")).toEqual(["3ème 2", "3ème 3"])
    }),
  )

  it(
    "un établissement inactif ou en brouillon alerte d'abord ; actif, non",
    inRollback(async () => {
      const { here, home, bare } = await setup()
      await bare("3ème 1")
      for (const status of ["inactive", "draft", "active"]) {
        await update("schools", here.id, { status })
        const { schoolActive, alerts } = await home()
        expect([schoolActive, alerts[0]?.kind], status).toEqual(status === "active" ? [true, "without_teacher"] : [false, "inactive"])
      }
    }),
  )

  it(
    "rien d'un autre établissement : ni chiffre, ni adoption, ni alerte, ni niveau",
    inRollback(async () => {
      const { levels, home, bare, fill } = await setup()
      const other = await school({ name: "Lycée Classique d'Abidjan", status: "inactive" })
      await fill(await bare("Tle D 9", levels.final, { school_id: other.id }), 2, 1)
      await support.teacher({ school: other })
      expect(await home()).toMatchObject({ figures: { classrooms: 0 }, levels: [], alerts: [], adoption: { total: 1 } })
      expect((await home(other)).schoolName).toBe("Lycée Classique d'Abidjan")
    }),
  )
})

describe("DirectionHomeQuery, budget et cache", () => {
  it(
    "16 requêtes au plus, quel que soit le volume, sans jamais lire les médailles",
    inRollback(async () => {
      const { levels, home, teacher, classroom, bare, fill } = await setup()
      const build = async (names: string[]) => {
        for (const [index, name] of names.entries()) {
          const room = await (index % 2 ? classroom : bare)(name, index % 2 ? levels.sixth : levels.third)
          await fill(room, 2, 1, [1])
          await teacher("Awa", { classrooms: [room] })
        }
      }
      await build(["C1"])
      const small = await statementsOf(home)
      expect(small.length).toBeLessThanOrEqual(16)
      expect(small.filter((sql) => sql.includes("exercise_badges"))).toEqual([])
      await build(["C2", "C3", "C4"])
      expect(await countQueries(home)).toBe(small.length)
    }),
  )

  it(
    "les mêmes chiffres à froid, à chaud et sans cache ; la relecture ne fait aucune requête",
    inRollback(async () => {
      const { here, home, classroom, fill } = await setup()
      await fill(await classroom("3ème 1"), 2, 1, [1])
      const live = await home()
      // Sans argument, l'accueil lit par le cache de la base.
      const kept = () => new DirectionHomeQuery().call({ schoolId: here.id })
      expect(await kept()).toEqual(live)
      expect(await kept()).toEqual(live)
      expect(await countQueries(kept)).toBe(0)
    }),
  )

  it(
    "en retard de 5 minutes au plus",
    inRollback(async () => {
      const { here, home, classroom } = await setup()
      const classrooms = async () => (await home(here, databaseCache)).figures.classrooms
      await classroom("3ème 1")
      expect(await classrooms()).toBe(1)
      await classroom("3ème 2")
      travelTo(later(299))
      expect(await classrooms()).toBe(1)
      travelTo(later(301))
      expect(await classrooms()).toBe(2)
    }),
  )

  it(
    "deux établissements ne partagent jamais une entrée",
    inRollback(async () => {
      const { here, home, classroom } = await setup()
      const other = await school({ name: "Lycée Classique d'Abidjan" })
      await classroom("3ème 1")
      expect((await home(here, databaseCache)).schoolName).toBe("Lycée Moderne de Cocody")
      expect(await home(other, databaseCache)).toMatchObject({ schoolName: "Lycée Classique d'Abidjan", figures: { classrooms: 0 } })
    }),
  )
})
