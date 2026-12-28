import { beforeEach, describe, expect, it } from "vitest"
import { LevelInput } from "../../../src/catalog/dtos/level-input.ts"
import { Level } from "../../../src/catalog/entities/level.ts"
import { ManageTaxonomyPolicy } from "../../../src/catalog/policies/manage-taxonomy-policy.ts"
import { CreateLevel } from "../../../src/catalog/use-cases/create-level.ts"
import { DeleteLevel } from "../../../src/catalog/use-cases/delete-level.ts"
import { UpdateLevel } from "../../../src/catalog/use-cases/update-level.ts"
import type { Actor } from "../../../src/identity/entities/actor.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { FakeAuditLog, FakeTransaction, teacher, team } from "../../school/fakes.ts"
import { codeOf, errorsOf, FakeClassroomPlan, FakeTaxonomy, NOW, okValue, outcome } from "../fakes.ts"

const fields = ({ id, slug, name, position, cycle }: Level) => [id, slug, name, position, cycle]
const changed = (operation: string, slug = "6eme") => ({
  action: "taxonomy.changed",
  actorId: 7,
  at: NOW,
  subjectType: "Level",
  subjectId: 1,
  metadata: { operation, slug },
})

let taxonomy: FakeTaxonomy
let auditLog: FakeAuditLog
let transaction: FakeTransaction
let classroomPlan: FakeClassroomPlan
const deps = () => ({ taxonomy, auditLog, transaction, classroomPlan, policy: new ManageTaxonomyPolicy(), clock: fixedClock(NOW) })

beforeEach(() => {
  taxonomy = new FakeTaxonomy()
  auditLog = new FakeAuditLog()
  transaction = new FakeTransaction()
  classroomPlan = new FakeClassroomPlan()
})

describe("CreateLevel", () => {
  const create = ({
    actor = team("content"),
    ...changes
  }: {
    actor?: Actor | null
    name?: string
    position?: string
    cycle?: string
  } = {}) => new CreateLevel(deps()).call({ actor, dto: new LevelInput({ name: "6ème", position: "1", cycle: "first", ...changes }) })

  it("crée un niveau ; son slug, dérivé du nom, est son code, et le journal le garde", async () => {
    expect(fields(okValue(await create()))).toEqual([1, "6eme", "6ème", 1, "first"])
    expect(auditLog.events[0]).toEqual(changed("create"))
    expect(transaction.calls).toBe(1)
  })

  it("D1 : un niveau du premier cycle au code connu reçoit son barème par défaut, inscrit au journal", async () => {
    await create({ name: "4ème" })

    const plan = await classroomPlan.plan()
    expect(["public", "private"].map((schoolType) => plan.count({ schoolType, levelId: 1 }))).toEqual([10, 4])
    expect(auditLog.events.slice(1).map(({ metadata }) => metadata)).toMatchObject([
      { school_type: "public", from: null, to: 10, source: "auto" },
      { school_type: "private", from: null, to: 4, source: "auto" },
    ])
  })

  it("sans règle sûre (autre niveau du premier cycle, second cycle), le barème reste indéfini", async () => {
    await create({ name: "Sixième bis" })
    await create({ name: "Tle", position: "7", cycle: "second" })

    expect(classroomPlan.saves).toEqual([])
    expect(auditLog.events.map(({ action }) => action)).toEqual(["taxonomy.changed", "taxonomy.changed"])
  })

  it("hors équipe, rien n'est écrit, même avec une saisie invalide : la policy passe en premier", async () => {
    expect(codeOf(await create({ actor: teacher() }))).toBe("forbidden")
    expect(codeOf(await create({ actor: null, name: "" }))).toBe("forbidden")
    expect([taxonomy.rows.level, auditLog.events]).toEqual([[], []])
  })

  it("refuse une saisie invalide, et une position négative (règle de l'entité)", async () => {
    const invalid = await create({ name: "", cycle: "both" })
    const negative = await create({ position: "-1" })

    expect([codeOf(invalid), Object.keys(errorsOf(invalid))]).toEqual(["invalid", ["name", "cycle"]])
    expect([codeOf(negative), Object.keys(errorsOf(negative))]).toEqual(["invalid", ["position"]])
    expect([taxonomy.rows.level, transaction.calls]).toEqual([[], 0])
  })

  it("un nom ou une position déjà pris : conflit sur le champ, rien au journal ni au barème", async () => {
    await create()

    expect(outcome(await create({ position: "2" }))).toEqual(["conflict", { name: ["taken"] }])
    expect(outcome(await create({ name: "5ème" }))).toEqual(["conflict", { position: ["taken"] }])
    expect(taxonomy.rows.level).toHaveLength(1)
    expect(auditLog.events.filter(({ action }) => action === "taxonomy.changed")).toHaveLength(1)
    expect(classroomPlan.saves).toHaveLength(1)
  })
})

describe("UpdateLevel", () => {
  const update = ({
    actor = team("content"),
    slug = "6eme",
    ...changes
  }: {
    actor?: Actor | null
    slug?: string
    name?: string
    position?: string
    cycle?: string
  } = {}) =>
    new UpdateLevel(deps()).call({ actor, slug, dto: new LevelInput({ name: "Sixième", position: "1", cycle: "first", ...changes }) })
  const stored = async () => (await taxonomy.findLevel({ slug: "6eme" }))?.name

  beforeEach(() => {
    taxonomy = new FakeTaxonomy({
      levels: [
        new Level({ id: 1, slug: "6eme", name: "6ème", position: 1, cycle: "first" }),
        new Level({ id: 2, slug: "5eme", name: "5ème", position: 2, cycle: "first" }),
      ],
    })
  })

  it("renommer un niveau ne change pas son slug : la génération des classes et les imports le reconnaissent", async () => {
    expect(fields(okValue(await update({ position: "3", cycle: "second" })))).toEqual([1, "6eme", "Sixième", 3, "second"])
    expect(await stored()).toBe("Sixième")
    expect(auditLog.events).toEqual([changed("update")])
    expect(transaction.calls).toBe(1)
  })

  it("hors équipe : forbidden, même pour un niveau inconnu ; en équipe, un niveau inconnu est introuvable", async () => {
    expect(codeOf(await update({ actor: teacher() }))).toBe("forbidden")
    expect(codeOf(await update({ actor: null, slug: "inconnu" }))).toBe("forbidden")
    expect(codeOf(await update({ slug: "inconnu" }))).toBe("not_found")
    expect([await stored(), auditLog.events, transaction.calls]).toEqual(["6ème", [], 0])
  })

  it("refuse une saisie invalide ou une position négative sans rien écrire", async () => {
    const [invalid, negative] = [await update({ name: "a".repeat(21) }), await update({ position: "-1" })]

    expect([codeOf(invalid), Object.keys(errorsOf(invalid))]).toEqual(["invalid", ["name"]])
    expect([codeOf(negative), Object.keys(errorsOf(negative))]).toEqual(["invalid", ["position"]])
    expect([await stored(), transaction.calls]).toEqual(["6ème", 0])
  })

  it("le nom d'un autre niveau : conflit sur le nom, rien au journal", async () => {
    expect(outcome(await update({ name: "5ème" }))).toEqual(["conflict", { name: ["taken"] }])
    expect(auditLog.events).toEqual([])
  })
})

describe("DeleteLevel", () => {
  const remove = (slug = "6eme", actor: Actor | null = team("content")) => new DeleteLevel(deps()).call({ actor, slug })
  const slugs = () => taxonomy.rows.level.map(({ slug }) => slug)

  beforeEach(() => {
    taxonomy = new FakeTaxonomy({
      levels: [
        new Level({ id: 1, slug: "6eme", name: "6ème", position: 1, cycle: "first" }),
        new Level({ id: 2, slug: "tle", name: "Tle", position: 7, cycle: "second" }),
      ],
      used: ["level:2"],
    })
  })

  it("supprime un niveau que rien n'utilise, et le journal le garde", async () => {
    expect(outcome(await remove())).toBe("ok")
    expect(slugs()).toEqual(["tle"])
    expect(auditLog.events).toEqual([changed("delete")])
    expect(transaction.calls).toBe(1)
  })

  it("un niveau utilisé n'est jamais supprimé : conflit avec la raison, aucune cascade", async () => {
    expect(outcome(await remove("tle"))).toEqual(["conflict", { base: ["referenced"] }])
    expect([slugs(), auditLog.events]).toEqual([["6eme", "tle"], []])
  })

  it("hors équipe : forbidden, même un niveau inconnu ; en équipe, un niveau inconnu est introuvable", async () => {
    expect(codeOf(await remove("6eme", teacher()))).toBe("forbidden")
    expect(codeOf(await remove("inconnu", null))).toBe("forbidden")
    expect(codeOf(await remove("inconnu"))).toBe("not_found")
    expect([slugs().length, auditLog.events, transaction.calls]).toEqual([2, [], 0])
  })
})
