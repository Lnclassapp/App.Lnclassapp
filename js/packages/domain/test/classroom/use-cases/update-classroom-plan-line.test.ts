import { beforeEach, expect, it } from "vitest"
import { ClassroomPlanLineInput } from "../../../src/classroom/dtos/classroom-plan-line-input.ts"
import { ManageClassroomPlanPolicy } from "../../../src/classroom/policies/manage-classroom-plan-policy.ts"
import { UpdateClassroomPlanLine } from "../../../src/classroom/use-cases/update-classroom-plan-line.ts"
import type { Actor } from "../../../src/identity/entities/actor.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { actor, codeOf, FakeAuditLog, FakeClassroomPlan, FakeTransaction, referential, taxonomyOf, unwrap } from "../fakes.ts"

const NOW = new Date("2026-09-28T12:00:00Z")
const TEAM = actor({ userId: 7, role: "team", teamRole: "content" })
/** La série E (id 99) est liée à la Tle, sans ligne au barème. */
const { lookup, plan } = referential({ undefinedSeries: "E" })

let classroomPlan: FakeClassroomPlan
let auditLog: FakeAuditLog
let transaction: FakeTransaction
beforeEach(() => {
  classroomPlan = new FakeClassroomPlan(plan)
  auditLog = new FakeAuditLog()
  transaction = new FakeTransaction()
})

type Options = { levelSlug?: string; seriesSlug?: string | null; publicCount?: string; privateCount?: string; actor?: Actor | null }
const update = ({ levelSlug = "6eme", seriesSlug = null, publicCount = "4", privateCount = "2", actor: by = TEAM }: Options = {}) =>
  new UpdateClassroomPlanLine({
    classroomPlan,
    taxonomy: taxonomyOf(lookup),
    auditLog,
    transaction,
    policy: new ManageClassroomPlanPolicy(),
    clock: fixedClock(NOW),
  }).call({ actor: by, levelSlug, seriesSlug, dto: new ClassroomPlanLineInput({ publicCount, privateCount }) })

it("un nombre changé est écrit et tracé, l'inchangé ni l'un ni l'autre", async () => {
  const line = unwrap(await update({ publicCount: "5" }))
  expect([line.name, line.counts]).toEqual(["6ème", { public: 5, private: 2 }])
  expect(classroomPlan.saved).toEqual([{ entries: [{ schoolType: "public", levelId: 1, seriesId: null, count: 5 }], at: NOW }])
  expect(transaction.calls).toBe(1)
  expect(auditLog.events).toEqual([
    {
      action: "classroom_plan.changed",
      actorId: 7,
      at: NOW,
      subjectType: "Level",
      subjectId: 1,
      metadata: { school_type: "public", level: "6eme", series: null, from: 4, to: 5, source: "manual" },
    },
  ])
})

it("un couple du second cycle, non défini jusque-là, reçoit ses deux nombres, chacun tracé depuis null", async () => {
  const line = unwrap(await update({ levelSlug: "tle", seriesSlug: "e", publicCount: "3", privateCount: "0" }))
  expect(line.name).toBe("Tle E")
  const slot = { levelId: 7, seriesId: 99 }
  expect(classroomPlan.saved.map(({ entries }) => entries)).toEqual([
    [
      { schoolType: "public", ...slot, count: 3 },
      { schoolType: "private", ...slot, count: 0 },
    ],
  ])
  const common = { level: "tle", series: "e", from: null, source: "manual" }
  expect(auditLog.events.map(({ metadata }) => metadata)).toEqual([
    { school_type: "public", to: 3, ...common },
    { school_type: "private", to: 0, ...common },
  ])
})

it("les mêmes nombres : succès, rien n'est écrit ni tracé", async () => {
  unwrap(await update({ levelSlug: "tle", seriesSlug: "d", publicCount: "6", privateCount: "3" }))
  expect(classroomPlan.saved).toEqual([])
  expect(auditLog.events).toEqual([])
  expect(transaction.calls).toBe(0)
})

it("un nombre invalide est refusé, rien n'est écrit", async () => {
  const result = await update({ publicCount: "31", privateCount: "" })
  expect(codeOf(result)).toBe("invalid")
  expect(result.ok ? [] : Object.keys(result.errors).sort()).toEqual(["private_count", "public_count"])
  expect(classroomPlan.saved).toEqual([])
})

it.each([
  { cas: "niveau inconnu", line: { levelSlug: "terminale" } },
  { cas: "série inconnue", line: { levelSlug: "tle", seriesSlug: "b" } },
  { cas: "couple non lié", line: { levelSlug: "2nde", seriesSlug: "d" } },
  { cas: "série au premier cycle", line: { levelSlug: "6eme", seriesSlug: "a" } },
  { cas: "aucune série au second", line: { levelSlug: "tle" } },
])("une ligne inconnue est introuvable : $cas", async ({ line }) => {
  expect(codeOf(await update(line))).toBe("not_found")
  expect(classroomPlan.saved).toEqual([])
})

it("l'équipe seulement, vérifiée d'abord", async () => {
  expect(codeOf(await update({ actor: actor({ userId: 7, role: "teacher", schoolId: 1 }) }))).toBe("forbidden")
  expect(codeOf(await update({ levelSlug: "inconnu", actor: null }))).toBe("forbidden")
  expect(classroomPlan.saved).toEqual([])
  expect(auditLog.events).toEqual([])
})
