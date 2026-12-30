import { join } from "node:path"
import { db, sql } from "@lnclass/db"
import { inRollback } from "@lnclass/db/testing"
import { expect, test } from "vitest"
import { ProgramOrder } from "#server/infrastructure/catalog/repositories/program-order.ts"
import { ReferentialCompleter } from "#server/infrastructure/catalog/repositories/referential-completer.ts"
import { countOf, createLevel, createMaterial, createSeries, defined, FIXTURES, rows, testDatabase } from "./support.ts"

// ADR-0123 §8 : sur Develop, le référentiel manquant est créé ; rien d'existant n'est modifié ni supprimé.
testDatabase()
const complete = () => new ReferentialCompleter().complete()
const bySlug = async (table: "levels" | "series" | "materials" | "drenas") =>
  new Map((await rows(table)).map((row) => [row.slug, row] as const))

test(
  "sur un référentiel vide, crée la base et dit quoi",
  inRollback(async () => {
    const created = await complete()

    expect(created.levels).toEqual(["6ème", "5ème", "4ème", "3ème", "2nde", "1ère", "Tle"])
    expect(created.series).toEqual(["A", "C", "A1", "A2", "D"])
    expect([created.pairs.length, created.materials.length, created.drenas.length]).toEqual([10, 7, 41])
    expect(created.pairs).toContain("Tle C")
    expect([created.conflicts, created.interruptions]).toEqual([[], []])
    // Le barème de l'ancienne migration : 4 niveaux et 6, 6, 4 couples par type d'établissement.
    expect((await rows("classroom_plan_entries")).map(({ id }) => id).toSorted()).toEqual(created.planEntries.toSorted())
    expect(created.planEntries).toHaveLength(28)
    const materials = await rows("materials")
    const position = (slug: string) => materials.find((material) => material.slug === slug)?.position
    expect(materials.find(({ slug }) => slug === "edhc")?.category).toBe("other")
    expect([position("edhc"), position("philosophie")]).toEqual([ProgramOrder.rank("edhc"), ProgramOrder.rank("philosophie")])
    expect((await rows("levels")).find(({ slug }) => slug === "tle")).toMatchObject({ position: 7, cycle: "second" })
  }),
)

test(
  "rejoué, ne crée rien",
  inRollback(async () => {
    const tables = ["levels", "series", "level_series", "materials", "drenas", "classroom_plan_entries"] as const
    await complete()
    const before = await countOf(...tables)

    expect(Object.values(await complete()).flat()).toEqual([])
    expect(await countOf(...tables)).toEqual(before)
  }),
)

test(
  "un niveau ou une matière déjà là se trouve par son slug et reste tel quel",
  inRollback(async () => {
    const level = await createLevel("Tle", 2)
    const material = await createMaterial("Mathématiques", { shortname: "Mat", category: "other" })
    const created = await complete()

    expect(created.levels).not.toContain("Tle")
    expect(created.materials).not.toContain("Mathématiques")
    expect((await rows("levels")).find(({ id }) => id === level.id)).toEqual(level)
    expect((await rows("materials")).find(({ id }) => id === material.id)).toEqual(material)
    const serieC = (await rows("series")).find(({ slug }) => slug === "c")
    expect((await rows("level_series")).some((pair) => pair.level_id === level.id && pair.series_id === serieC?.id)).toBe(true)
  }),
)

test(
  "une position tenue prend la suivante libre ; un nom ou un abrégé tenu est un conflit, jamais une erreur",
  inRollback(async () => {
    await createLevel("Terminale", 6)
    await createMaterial("Maths appliquées", { shortname: "Maths" })
    const created = await complete()

    const positions = new Map((await rows("levels")).map(({ slug, position }) => [slug, position]))
    expect(["terminale", "1ere", "tle"].map((slug) => positions.get(slug))).toEqual([6, 7, 8])
    expect(created.levels.slice(-2)).toEqual(["1ère (position 7)", "Tle (position 8)"])
    expect(created.conflicts).toEqual(["matière Mathématiques"])
    expect((await bySlug("materials")).has("mathematiques")).toBe(false)
    expect(created.materials).toHaveLength(6)
  }),
)

test(
  "un niveau ou une série dont le nom est tenu sous un autre slug est un conflit, ses couples sont sautés",
  inRollback(async () => {
    const [level, series] = [await createLevel("Terminale"), await createSeries("X")]
    await db().updateTable("levels").set({ name: "Tle" }).where("id", "=", level.id).execute()
    await db().updateTable("series").set({ name: "C" }).where("id", "=", series.id).execute()
    const created = await complete()

    expect(created.conflicts).toEqual(["niveau Tle", "série C"])
    expect(created.pairs.filter((pair) => pair.startsWith("Tle") || pair.endsWith(" C"))).toEqual([])
    expect(created.pairs).toContain("1ère A1")
  }),
)

test.for([
  [Object.assign(new Error("coupée"), { code: "08006" }), "barème (08006 : coupée)"],
  [new TypeError("x".repeat(200)), `barème (TypeError : ${"x".repeat(157)}...)`],
] as const)("un barème qui échoue n'écrit aucune entrée, le dit, et les DRENA sont créées : %s", ([error, message]) =>
  inRollback(async () => {
    const fillPlan = async () => {
      await sql`INSERT INTO classroom_plan_entries (school_type, level_id, count, created_at, updated_at)
        SELECT 'public', id, 1, now(), now() FROM levels`.execute(db())
      throw error
    }
    const created = await new ReferentialCompleter({ fillPlan }).complete()

    expect([created.planEntries, created.drenas.length, created.interruptions]).toEqual([[], 41, [message]])
    expect(await countOf("classroom_plan_entries")).toEqual([0])
  })(),
)

test(
  "une liste de DRENA illisible est une interruption, pas une erreur",
  inRollback(async () => {
    const created = await new ReferentialCompleter({ drenas: join(FIXTURES, "absent-drenas.yml") }).complete()

    expect(created.interruptions.map((text) => text.replace(/ : .*\)$/, ")"))).toEqual(["DRENA (ENOENT)"])
    expect(created.planEntries.length).toBeGreaterThan(0)
  }),
)

test(
  "une entrée du barème et une DRENA déjà là restent telles quelles ; seules les absentes s'ajoutent",
  inRollback(async () => {
    await complete()
    const [entry, removed] = await rows("classroom_plan_entries")
    await db().updateTable("classroom_plan_entries").set({ count: 0 }).where("id", "=", defined(entry).id).execute()
    await db().deleteFrom("classroom_plan_entries").where("id", "=", defined(removed).id).execute()
    await db().updateTable("drenas").set({ name: "Abidjan Un" }).where("slug", "=", "drena-abidjan-1").execute()
    await db().deleteFrom("drenas").where("slug", "=", "drena-aboisso").execute()
    const created = await complete()

    expect((await rows("classroom_plan_entries")).find(({ id }) => id === entry?.id)?.count).toBe(0)
    expect((await bySlug("drenas")).get("drena-abidjan-1")).toMatchObject({ name: "Abidjan Un" })
    expect([created.planEntries.length, created.drenas]).toEqual([1, ["Aboisso"]])
  }),
)

// Hors transaction de test : une vraie erreur de la base couperait la suite. En dernier, il laisse ses lignes.
test("une étape interrompue garde ce qui est créé, dit pourquoi, et les suivantes sont tentées", async () => {
  await sql`ALTER TABLE materials RENAME TO materials_absent`.execute(db())
  const created = await complete()

  expect([created.levels.length, created.conflicts, created.drenas.length]).toEqual([7, [], 41])
  expect(created.interruptions).toEqual(['matières (42P01 : relation "materials" does not exist)'])
})
