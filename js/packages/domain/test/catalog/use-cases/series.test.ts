import { beforeEach, describe, expect, it } from "vitest"
import { SeriesInput } from "../../../src/catalog/dtos/series-input.ts"
import { Series } from "../../../src/catalog/entities/series.ts"
import { ManageTaxonomyPolicy } from "../../../src/catalog/policies/manage-taxonomy-policy.ts"
import { CreateSeries } from "../../../src/catalog/use-cases/create-series.ts"
import { DeleteSeries } from "../../../src/catalog/use-cases/delete-series.ts"
import { UpdateSeries } from "../../../src/catalog/use-cases/update-series.ts"
import type { Actor } from "../../../src/identity/entities/actor.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { FakeAuditLog, FakeTransaction, teacher, team } from "../../school/fakes.ts"
import { codeOf, errorsOf, FakeTaxonomy, NOW, okValue, outcome } from "../fakes.ts"

const fields = ({ id, slug, name }: Series) => [id, slug, name]
const changed = (change: string, slug: string, subjectId: number) => ({
  action: "taxonomy.changed",
  actorId: 7,
  subjectType: "Series",
  subjectId,
  metadata: { change, slug },
  at: NOW,
})

let taxonomy: FakeTaxonomy
let auditLog: FakeAuditLog
let transaction: FakeTransaction
const deps = () => ({ taxonomy, auditLog, transaction, policy: new ManageTaxonomyPolicy(), clock: fixedClock(NOW) })
const names = () => taxonomy.rows.series.map(({ name }) => name)

beforeEach(() => {
  taxonomy = new FakeTaxonomy({
    series: [new Series({ id: 1, slug: "d", name: "D" }), new Series({ id: 2, slug: "c", name: "C" })],
    used: ["series:2"],
  })
  auditLog = new FakeAuditLog()
  transaction = new FakeTransaction()
})

describe("CreateSeries", () => {
  const create = (name = "A1", actor: Actor | null = team("content")) =>
    new CreateSeries(deps()).call({ actor, dto: new SeriesInput({ name }) })

  it("crée la série, slug dérivé du nom, et l'inscrit au journal dans la transaction", async () => {
    expect(fields(okValue(await create(" A1 ")))).toEqual([3, "a1", "A1"])
    expect(auditLog.events).toEqual([changed("series.created", "a1", 3)])
    expect(transaction.calls).toBe(1)
  })

  it("hors de l'équipe : forbidden, avant même la saisie, et rien n'est écrit", async () => {
    expect(codeOf(await create("A1", teacher()))).toBe("forbidden")
    expect(codeOf(await create("", null))).toBe("forbidden")
    expect([names(), auditLog.events]).toEqual([["D", "C"], []])
  })

  it("une saisie invalide : invalid avec les erreurs du formulaire, sans écriture", async () => {
    const result = await create("a".repeat(11))

    expect([codeOf(result), Object.keys(errorsOf(result))]).toEqual(["invalid", ["name"]])
    expect([names(), transaction.calls]).toEqual([["D", "C"], 0])
  })

  it("un nom déjà pris : conflict sur le nom, sans journal", async () => {
    expect(outcome(await create("C"))).toEqual(["conflict", { name: ["taken"] }])
    expect(auditLog.events).toEqual([])
  })
})

describe("UpdateSeries", () => {
  const update = ({ slug = "d", name = "Série D", actor = team("content") }: { slug?: string; name?: string; actor?: Actor | null } = {}) =>
    new UpdateSeries(deps()).call({ actor, slug, dto: new SeriesInput({ name }) })

  it("renommer une série garde son slug, et l'inscrit au journal", async () => {
    expect(fields(okValue(await update()))).toEqual([1, "d", "Série D"])
    expect(names()).toEqual(["Série D", "C"])
    expect(auditLog.events).toEqual([changed("series.updated", "d", 1)])
    expect(transaction.calls).toBe(1)
  })

  it("hors de l'équipe : forbidden ; une série inconnue : not_found ; rien n'est écrit", async () => {
    expect(codeOf(await update({ actor: teacher() }))).toBe("forbidden")
    expect(codeOf(await update({ actor: null, slug: "inconnue" }))).toBe("forbidden")
    expect(codeOf(await update({ slug: "inconnue" }))).toBe("not_found")
    expect([names(), auditLog.events]).toEqual([["D", "C"], []])
  })

  it("une saisie invalide : invalid ; le nom d'une autre série : conflict, sans journal", async () => {
    const invalid = await update({ name: "" })

    expect([codeOf(invalid), Object.keys(errorsOf(invalid)), transaction.calls]).toEqual(["invalid", ["name"], 0])
    expect(outcome(await update({ name: "C" }))).toEqual(["conflict", { name: ["taken"] }])
    expect(auditLog.events).toEqual([])
  })
})

describe("DeleteSeries", () => {
  const remove = (slug = "d", actor: Actor | null = team("content")) => new DeleteSeries(deps()).call({ actor, slug })

  it("supprime une série vierge, la renvoie, et l'inscrit au journal", async () => {
    expect(fields(okValue(await remove()))).toEqual([1, "d", "D"])
    expect(names()).toEqual(["C"])
    expect(auditLog.events).toEqual([changed("series.deleted", "d", 1)])
    expect(transaction.calls).toBe(1)
  })

  it("une série liée ou utilisée : conflict avec sa raison ; rien n'est supprimé ni inscrit", async () => {
    expect(outcome(await remove("c"))).toEqual(["conflict", { base: ["referenced"] }])
    expect([names(), auditLog.events]).toEqual([["D", "C"], []])
  })

  it("hors de l'équipe : forbidden ; une série inconnue : not_found", async () => {
    expect(codeOf(await remove("d", teacher()))).toBe("forbidden")
    expect(codeOf(await remove("d", null))).toBe("forbidden")
    expect(codeOf(await remove("inconnue"))).toBe("not_found")
    expect(names()).toEqual(["D", "C"])
  })
})
