import { expect, test } from "vitest"
import type { TaxonomyRepositoryPort } from "../../../src/catalog/ports/taxonomy-repository-port.ts"
import { ClassroomPlan } from "../../../src/classroom/entities/classroom-plan.ts"
import type { ClassroomPlanRepositoryPort } from "../../../src/classroom/ports/classroom-plan-repository-port.ts"
import { GrantSecondCycle } from "../../../src/school/use-cases/grant-second-cycle.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { success } from "../../../src/shared/result.ts"
import { FakeSchoolStore, FakeTransaction, referential, stub } from "../fakes.ts"

const NOW = new Date("2026-10-01T09:00:00Z")
const { lookup, entries } = referential()
const SECOND_CYCLE = new Set(lookup.levels.filter((level) => !level.isFirstCycle).map(({ id }) => id))

function setup() {
  const store = new FakeSchoolStore()
  const repair = (batchSize = 200) =>
    new GrantSecondCycle({
      schools: store.schools,
      classrooms: store.classroomRepository,
      taxonomy: stub<TaxonomyRepositoryPort>({ lookup: async () => lookup }),
      classroomPlan: stub<ClassroomPlanRepositoryPort>({ plan: async () => new ClassroomPlan({ entries }) }),
      transaction: new FakeTransaction(store.snapshot),
      clock: fixedClock(NOW),
      batchSize,
    }).call()
  const addClassroom = (schoolId: number, name: string, levelId: number) =>
    store.classrooms.push({ publicId: name, schoolId, schoolYear: "2026-2027", name, levelId, seriesId: null })
  const secondCycle = (name: string) => store.classroomsOf(name).filter(({ levelId }) => SECOND_CYCLE.has(levelId)).length
  return { store, repair, addClassroom, secondCycle }
}

test("une école au premier cycle reçoit les deux cycles et ses classes du second, le premier gardé tel quel", async () => {
  const { store, repair, addClassroom, secondCycle } = setup()
  addClassroom(store.add({ name: "Collège Moderne", cycle: "first" }), "6ème 1", 1)
  expect(await repair()).toEqual(success({ schools: 1, classrooms: 49, failed: [] }))
  expect(store.named("Collège Moderne")?.cycle).toBe("both")
  expect(secondCycle("Collège Moderne")).toBe(49)
  expect(store.classrooms).toHaveLength(50)
  expect(new Set(store.classrooms.map(({ schoolYear }) => schoolYear))).toEqual(new Set(["2026-2027"]))
})

test("une école privée suit le barème privé ; une école inactive est laissée", async () => {
  const { store, repair, secondCycle } = setup()
  store.add({ name: "Collège privé", schoolType: "private", cycle: "first" })
  store.add({ name: "Collège fermé", cycle: "first", status: "inactive" })
  await repair()
  expect(secondCycle("Collège privé")).toBe(26)
  expect(store.named("Collège fermé")?.cycle).toBe("first")
  expect(store.classroomsOf("Collège fermé")).toEqual([])
})

test("rejouable, par petits lots ; ni les écoles aux deux cycles ni les noms existants ne sont touchés", async () => {
  const { store, repair, addClassroom } = setup()
  store.add({ name: "Lycée", cycle: "both" })
  const ids = ["Collège 1", "Collège 2", "Collège 3"].map((name) => store.add({ name, cycle: "first" }))
  addClassroom(ids[0] ?? 0, "2nde A 1", 5)
  expect(await repair(2)).toEqual(success({ schools: 3, classrooms: 48 + 49 + 49, failed: [] }))
  expect(await repair()).toEqual(success({ schools: 0, classrooms: 0, failed: [] }))
  expect(store.classroomsOf("Lycée")).toEqual([])
  expect(store.classroomsOf("Collège 1").filter(({ name }) => name === "2nde A 1")).toHaveLength(1)
})

test("une école que la base refuse reste au premier cycle, sans classe ; les autres sont réparées", async () => {
  const { store, repair } = setup()
  store.add({ name: "Collège Fragile", cycle: "first" })
  store.add({ name: "Collège Solide", cycle: "first" })
  store.fragile = "Collège Fragile"
  expect(await repair()).toEqual(success({ schools: 1, classrooms: 49, failed: ["sch-1"] }))
  expect(store.named("Collège Fragile")?.cycle).toBe("first")
  expect(store.classroomsOf("Collège Fragile")).toEqual([])
  expect(store.named("Collège Solide")?.cycle).toBe("both")
})

test("une école qui ne peut être enregistrée est signalée et ne reçoit aucune classe", async () => {
  const { store, repair } = setup()
  store.add({ name: "Collège Moderne", cycle: "first" })
  store.refusesUpdates = true
  expect(await repair()).toEqual(success({ schools: 0, classrooms: 0, failed: ["sch-1"] }))
  expect(store.classrooms).toEqual([])
})
