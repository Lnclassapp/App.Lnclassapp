import { beforeEach, describe, expect, it } from "vitest"
import { Level } from "../../../src/catalog/entities/level.ts"
import { Series } from "../../../src/catalog/entities/series.ts"
import { ManageTaxonomyPolicy } from "../../../src/catalog/policies/manage-taxonomy-policy.ts"
import { LinkLevelSeries } from "../../../src/catalog/use-cases/link-level-series.ts"
import { UnlinkLevelSeries } from "../../../src/catalog/use-cases/unlink-level-series.ts"
import type { Actor } from "../../../src/identity/entities/actor.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { FakeAuditLog, FakeTransaction, teacher, team } from "../../school/fakes.ts"
import { codeOf, FakeClassroomPlan, FakeTaxonomy, NOW, outcome } from "../fakes.ts"

type Pair = { levelSlug?: string; seriesSlug?: string; actor?: Actor | null }

const rows = () => ({
  levels: [
    new Level({ id: 7, slug: "tle", name: "Tle", cycle: "second" }),
    new Level({ id: 1, slug: "6eme", name: "6ème", cycle: "first" }),
  ],
  series: [new Series({ id: 105, slug: "d", name: "D" })],
})
const seriesChange = (change: string) => ({
  action: "taxonomy.changed",
  actorId: 7,
  subjectType: "Series",
  subjectId: 105,
  metadata: { change, level: "tle", series: "d" },
  at: NOW,
})

let taxonomy: FakeTaxonomy
let auditLog: FakeAuditLog
let transaction: FakeTransaction
let classroomPlan: FakeClassroomPlan
const deps = () => ({ taxonomy, auditLog, transaction, classroomPlan, policy: new ManageTaxonomyPolicy(), clock: fixedClock(NOW) })

beforeEach(() => {
  taxonomy = new FakeTaxonomy(rows())
  auditLog = new FakeAuditLog()
  transaction = new FakeTransaction()
  classroomPlan = new FakeClassroomPlan()
})

describe("LinkLevelSeries", () => {
  const link = ({ actor = team("content"), levelSlug = "tle", seriesSlug = "d" }: Pair = {}) =>
    new LinkLevelSeries(deps()).call({ actor, levelSlug, seriesSlug })

  it("lie la série au niveau, à l'heure de l'horloge, et l'inscrit au journal", async () => {
    expect(outcome(await link())).toBe("ok")
    expect(taxonomy.pairs).toEqual([[7, 105, NOW]])
    expect(auditLog.events[0]).toEqual(seriesChange("level_series.linked"))
    expect(transaction.calls).toBe(1)
  })

  it("D1 : le couple nouveau reçoit ses nombres par défaut au barème, chacun inscrit comme automatique", async () => {
    await link()

    const plan = await classroomPlan.plan()
    expect(["public", "private"].map((schoolType) => plan.count({ schoolType, levelId: 7, seriesId: 105 }))).toEqual([6, 3])
    const entry = (school_type: string, to: number) => ({
      action: "classroom_plan.changed",
      actorId: 7,
      at: NOW,
      subjectType: "Level",
      subjectId: 7,
      metadata: { school_type, level: "tle", series: "d", from: null, to, source: "auto" },
    })
    expect(auditLog.events.slice(1)).toEqual([entry("public", 6), entry("private", 3)])
  })

  it("un nombre gardé d'une liaison passée n'est jamais écrasé", async () => {
    const kept = (["public", "private"] as const).map((schoolType) => ({ schoolType, levelId: 7, seriesId: 105, count: 1 }))
    classroomPlan = new FakeClassroomPlan(kept)

    expect(outcome(await link())).toBe("ok")
    expect(classroomPlan.saves).toEqual([])
    expect(auditLog.events).toHaveLength(1)
  })

  it("un couple déjà lié : conflict already_linked, sans journal ni barème", async () => {
    taxonomy = new FakeTaxonomy({ ...rows(), pairs: [[7, 105]] })

    expect(outcome(await link())).toEqual(["conflict", { base: ["already_linked"] }])
    expect([auditLog.events, classroomPlan.saves]).toEqual([[], []])
  })

  it("un niveau du premier cycle n'ouvre aucune série : invalid, sans écriture ni journal", async () => {
    expect(outcome(await link({ levelSlug: "6eme" }))).toEqual(["invalid", { base: ["first_cycle"] }])
    expect([taxonomy.pairs, auditLog.events, transaction.calls]).toEqual([[], [], 0])
  })

  it("hors de l'équipe : forbidden ; un niveau ou une série inconnus : not_found", async () => {
    expect(codeOf(await link({ actor: teacher() }))).toBe("forbidden")
    expect(codeOf(await link({ actor: null }))).toBe("forbidden")
    expect(codeOf(await link({ levelSlug: "inconnu" }))).toBe("not_found")
    expect(codeOf(await link({ seriesSlug: "inconnue" }))).toBe("not_found")
    expect([taxonomy.pairs, auditLog.events]).toEqual([[], []])
  })
})

describe("UnlinkLevelSeries", () => {
  const unlink = ({ actor = team("content"), levelSlug = "tle", seriesSlug = "d" }: Pair = {}) =>
    new UnlinkLevelSeries(deps()).call({ actor, levelSlug, seriesSlug })

  beforeEach(() => {
    taxonomy = new FakeTaxonomy({ ...rows(), pairs: [[7, 105]] })
  })

  it("retire un couple inutilisé, et l'inscrit au journal", async () => {
    expect(outcome(await unlink())).toBe("ok")
    expect(taxonomy.pairs).toEqual([])
    expect(auditLog.events).toEqual([seriesChange("level_series.unlinked")])
    expect(transaction.calls).toBe(1)
  })

  it("un couple utilisé par une classe ou un cours est refusé avec sa raison, jamais en silence", async () => {
    taxonomy = new FakeTaxonomy({ ...rows(), pairs: [[7, 105]], used: ["pair:7:105"] })

    expect(outcome(await unlink())).toEqual(["conflict", { base: ["referenced"] }])
    expect([taxonomy.pairs, auditLog.events]).toEqual([[[7, 105]], []])
  })

  it("hors de l'équipe : forbidden ; un niveau ou une série inconnus : not_found", async () => {
    expect(codeOf(await unlink({ actor: teacher() }))).toBe("forbidden")
    expect(codeOf(await unlink({ actor: null }))).toBe("forbidden")
    expect(codeOf(await unlink({ levelSlug: "inconnu" }))).toBe("not_found")
    expect(codeOf(await unlink({ seriesSlug: "inconnue" }))).toBe("not_found")
    expect(taxonomy.pairs).toEqual([[7, 105]])
  })
})
