import { beforeEach, describe, expect, it } from "vitest"
import { MaterialInput } from "../../../src/catalog/dtos/material-input.ts"
import { Material } from "../../../src/catalog/entities/material.ts"
import { ManageTaxonomyPolicy } from "../../../src/catalog/policies/manage-taxonomy-policy.ts"
import { CreateMaterial } from "../../../src/catalog/use-cases/create-material.ts"
import { DeleteMaterial } from "../../../src/catalog/use-cases/delete-material.ts"
import { UpdateMaterial } from "../../../src/catalog/use-cases/update-material.ts"
import type { Actor } from "../../../src/identity/entities/actor.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { FakeAuditLog, FakeTransaction, student, teacher, team } from "../../school/fakes.ts"
import { codeOf, errorsOf, FakeTaxonomy, NOW, okValue, outcome } from "../fakes.ts"

type Changes = { actor?: Actor | null; slug?: string; name?: string; shortname?: string; category?: string | null }

const SVT = { id: 203, slug: "svt", name: "SVT", shortname: "SVT", category: "science" }
const FRENCH = { id: 204, slug: "francais", name: "Français", shortname: "Fr", category: "literature" }
const changed = (subjectId: number, metadata: object) => ({
  action: "taxonomy.changed",
  actorId: 7,
  at: NOW,
  subjectType: "Material",
  subjectId,
  metadata,
})

let taxonomy: FakeTaxonomy
let auditLog: FakeAuditLog
let transaction: FakeTransaction
const deps = () => ({ taxonomy, auditLog, transaction, policy: new ManageTaxonomyPolicy(), clock: fixedClock(NOW) })
const dto = (changes: Changes) => new MaterialInput({ name: "SVT", shortname: "SVT", category: "science", ...changes })
const slugs = () => taxonomy.rows.material.map(({ slug }) => slug)

beforeEach(() => {
  taxonomy = new FakeTaxonomy({ materials: [new Material(SVT), new Material(FRENCH)], used: ["material:204"] })
  auditLog = new FakeAuditLog()
  transaction = new FakeTransaction()
})

describe("CreateMaterial", () => {
  const create = ({ actor = team("content"), ...changes }: Changes = {}) => new CreateMaterial(deps()).call({ actor, dto: dto(changes) })

  beforeEach(() => {
    taxonomy = new FakeTaxonomy({ materials: [new Material(FRENCH)] })
  })

  it("crée la matière avec sa catégorie, casse gardée, dans une transaction, et l'inscrit au journal", async () => {
    const { id, name, shortname, category, slug } = okValue(await create({ name: "  SVT " }))

    expect([name, shortname, category, slug]).toEqual(["SVT", "SVT", "science", "svt"])
    expect(auditLog.events).toEqual([changed(id, { change: "created", slug: "svt" })])
    expect(transaction.calls).toBe(1)
  })

  it("hors de l'équipe : refus, rien n'est écrit", async () => {
    for (const actor of [teacher(), null]) expect(codeOf(await create({ actor }))).toBe("forbidden")
    expect([slugs(), auditLog.events, transaction.calls]).toEqual([["francais"], [], 0])
  })

  it("sans catégorie : invalid, avec l'erreur sur la catégorie, et rien n'est écrit", async () => {
    const result = await create({ category: null })

    expect([codeOf(result), Object.keys(errorsOf(result))]).toEqual(["invalid", ["category"]])
    expect([slugs(), transaction.calls]).toEqual([["francais"], 0])
  })

  it("un nom ou un abrégé déjà pris : conflict sur le champ, sans journal", async () => {
    expect(outcome(await create({ name: "Français", shortname: "FR2" }))).toEqual(["conflict", { name: ["taken"] }])
    expect(outcome(await create({ name: "Français langue", shortname: "Fr" }))).toEqual(["conflict", { shortname: ["taken"] }])
    expect(auditLog.events).toEqual([])
  })
})

describe("UpdateMaterial", () => {
  const update = ({ actor = team("content"), slug = "svt", ...changes }: Changes = {}) =>
    new UpdateMaterial(deps()).call({ actor, slug, dto: dto(changes) })
  const stored = async () => {
    const material = await taxonomy.findMaterial({ slug: "svt" })
    return [material?.name, material?.category]
  }

  it("renommer garde le slug et la catégorie : le ton de la matière ne change pas", async () => {
    const name = "Sciences de la Vie et de la Terre"
    const material = okValue(await update({ name }))

    expect([material.id, material.slug, material.name, material.category]).toEqual([203, "svt", name, "science"])
    expect(await stored()).toEqual([name, "science"])
    expect(auditLog.events).toEqual([changed(203, { change: "updated", slug: "svt", changes: { name: ["SVT", name] } })])
    expect(transaction.calls).toBe(1)
  })

  it("changer la catégorie change le ton ; le nom et le slug restent", async () => {
    const { slug, name, shortname, category } = okValue(await update({ category: "other", shortname: "Bio" }))

    expect([slug, name, shortname, category]).toEqual(["svt", "SVT", "Bio", "other"])
    expect(await stored()).toEqual(["SVT", "other"])
    expect(auditLog.events.map(({ metadata }) => metadata?.changes)).toEqual([
      { shortname: ["SVT", "Bio"], category: ["science", "other"] },
    ])
  })

  it("hors de l'équipe : refus ; une matière inconnue : not_found ; rien n'est écrit", async () => {
    expect(codeOf(await update({ actor: student(), category: "other" }))).toBe("forbidden")
    expect(codeOf(await update({ slug: "latin" }))).toBe("not_found")
    expect([await stored(), transaction.calls]).toEqual([["SVT", "science"], 0])
  })

  it("une saisie invalide : invalid, la matière est intacte", async () => {
    const result = await update({ category: "", name: "a".repeat(41) })

    expect([codeOf(result), Object.keys(errorsOf(result))]).toEqual(["invalid", ["name", "category"]])
    expect([await stored(), transaction.calls]).toEqual([["SVT", "science"], 0])
  })

  it("le nom d'une autre matière : conflict, sans journal", async () => {
    expect(outcome(await update({ name: "Français" }))).toEqual(["conflict", { name: ["taken"] }])
    expect([await stored(), auditLog.events]).toEqual([["SVT", "science"], []])
  })
})

describe("DeleteMaterial", () => {
  const remove = (slug: string, actor: Actor | null = team("content")) => new DeleteMaterial(deps()).call({ actor, slug })

  it("supprime une matière vierge et l'inscrit au journal", async () => {
    expect(outcome(await remove("svt"))).toBe("ok")
    expect(slugs()).toEqual(["francais"])
    expect(auditLog.events).toEqual([changed(203, { change: "deleted", slug: "svt", name: "SVT" })])
    expect(transaction.calls).toBe(1)
  })

  it("une matière portée par un cours ou un enseignant : conflict avec la raison, rien n'est supprimé", async () => {
    expect(outcome(await remove("francais"))).toEqual(["conflict", { base: ["referenced"] }])
    expect([slugs(), auditLog.events]).toEqual([["svt", "francais"], []])
  })

  it("hors de l'équipe : refus ; une matière inconnue : not_found ; rien n'est supprimé", async () => {
    expect(codeOf(await remove("svt", teacher()))).toBe("forbidden")
    expect(codeOf(await remove("latin"))).toBe("not_found")
    expect([slugs(), transaction.calls]).toEqual([["svt", "francais"], 0])
  })
})
