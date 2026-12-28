import { expect, test } from "vitest"
import { ClassroomPlan } from "../../../src/classroom/entities/classroom-plan.ts"
import { ClassroomPlanDefaults } from "../../../src/classroom/entities/classroom-plan-defaults.ts"

const level = (slug: string) => ({ id: 7, slug })
const series = (slug: string) => ({ id: 105, slug })
const EMPTY = new ClassroomPlan({ entries: [] })

test.each(["2nde", "1ere", "terminale-pro"])("%s, second cycle : 6 public et 3 privé par série liée", (slug) => {
  expect(ClassroomPlanDefaults.countsFor({ level: level(slug), series: series("a") })).toEqual({ public: 6, private: 3 })
})

test.each([
  ["c", 2, 1],
  ["d", 6, 3],
  ["a1", 3, 2],
  ["a2", 2, 2],
  ["e", 6, 3],
])("Tle %s : %i public et %i privé", (slug, pub, priv) => {
  expect(ClassroomPlanDefaults.countsFor({ level: level("tle"), series: series(slug) })).toEqual({ public: pub, private: priv })
})

test("premier cycle : les nombres de l'ancien barème ; aucune règle sûre pour un autre niveau", () => {
  const counts = (slug: string) => ClassroomPlanDefaults.countsFor({ level: level(slug), series: null })
  expect(["6eme", "5eme", "4eme", "3eme"].map(counts)).toEqual([
    { public: 4, private: 2 },
    { public: 4, private: 2 },
    { public: 10, private: 4 },
    { public: 10, private: 4 },
  ])
  expect(["sixieme", "tle"].map(counts)).toEqual([null, null])
})

test("les entrées manquantes seulement : un nombre présent, même 0, n'est jamais écrasé", () => {
  const entry = { levelId: 7, seriesId: 105 }
  const missing = (plan: ClassroomPlan) => ClassroomPlanDefaults.missingEntries({ plan, level: level("tle"), series: series("d") })

  expect(missing(new ClassroomPlan({ entries: [{ ...entry, schoolType: "private", count: 0 }] }))).toEqual([
    { ...entry, schoolType: "public", count: 6 },
  ])
  const full = ClassroomPlan.SCHOOL_TYPES.map((schoolType) => ({ ...entry, schoolType, count: 1 }))
  expect(missing(new ClassroomPlan({ entries: full }))).toEqual([])
  expect(ClassroomPlanDefaults.missingEntries({ plan: EMPTY, level: level("autre"), series: null })).toEqual([])
})

test("remplir écrit les entrées manquantes et trace chacune ; rien à remplir, rien n'est écrit", async () => {
  const at = new Date("2026-12-09T08:00:00Z")
  const written: unknown[] = []
  const fill = (slug: string) =>
    ClassroomPlanDefaults.fill({
      classroomPlan: { plan: async () => EMPTY, save: async (input) => void written.push(input) },
      auditLog: { record: async (event) => written.push(event) > 0 },
      actor: { userId: 3 },
      level: level(slug),
      series: slug === "tle" ? series("c") : null,
      at,
    })
  expect(await fill("autre")).toEqual([])
  expect(written).toEqual([])

  const entries = [
    { schoolType: "public", levelId: 7, seriesId: 105, count: 2 },
    { schoolType: "private", levelId: 7, seriesId: 105, count: 1 },
  ]
  expect(await fill("tle")).toEqual(entries)
  const traced = entries.map(({ schoolType, count }) => ({
    action: "classroom_plan.changed",
    actorId: 3,
    at,
    subjectType: "Level",
    subjectId: 7,
    metadata: { school_type: schoolType, level: "tle", series: "c", from: null, to: count, source: "auto" },
  }))
  expect(written).toEqual([{ entries, at }, ...traced])
})
