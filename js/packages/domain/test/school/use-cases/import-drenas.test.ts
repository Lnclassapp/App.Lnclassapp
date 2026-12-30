import { expect, test } from "vitest"
import { ImportKind } from "../../../src/catalog/entities/import-kind.ts"
import { ManageSchoolPolicy } from "../../../src/school/policies/manage-school-policy.ts"
import type { DrenaRepositoryPort, DrenaRow } from "../../../src/school/ports/drena-repository-port.ts"
import { ImportDrenas } from "../../../src/school/use-cases/import-drenas.ts"
import { success } from "../../../src/shared/result.ts"
import { runImport, stub } from "../fakes.ts"

const AT = new Date("2026-09-29T10:00:00Z")
type Stored = Omit<DrenaRow, "publicId">
const BOUAKE = { name: "Bouake 1", slug: "drena-bouake-1" }

function setup(...stored: Stored[]) {
  const inserted: { rows: readonly DrenaRow[]; at: Date }[] = []
  const adapter = new ImportDrenas({
    drenas: stub<DrenaRepositoryPort>({
      idsBySlug: async () => new Map(stored.map(({ slug }, index) => [slug, index + 1])),
      takenNames: async () => new Set(stored.map(({ name }) => name)),
      async insertMany(input) {
        inserted.push(input)
        return input.rows.length
      },
    }),
  })
  const validate = async (root: unknown) =>
    adapter.validateRoot({ root, path: "drenas[0]", context: await adapter.prepare({ target: null }) })
  const run = (...drenas: object[]) =>
    runImport(adapter, { kind: "drenas", document: { format: "lnclass.drenas", version: 1, drenas }, at: AT })
  const names = () => inserted.flatMap(({ rows }) => rows.map(({ name, slug }) => [name, slug]))
  return { adapter, validate, run, inserted, names }
}

test("le type et le droit sont ceux du registre ; valider n'écrit rien", async () => {
  const { validate, inserted } = setup()
  await validate({ name: "Abidjan 1" })
  expect(inserted).toEqual([])
  expect(ImportDrenas.KIND).toBe("drenas")
  expect(ImportDrenas.POLICY).toBe(ManageSchoolPolicy)
  expect(ImportKind.fetch(ImportDrenas.KIND).policy).toBeInstanceOf(ImportDrenas.POLICY)
})

test("aucune cible ; le contexte tient les slugs et les noms en base", async () => {
  const { adapter } = setup(BOUAKE)
  expect(await adapter.resolveTarget()).toEqual(success())
  const context = await adapter.prepare({ target: null })
  expect(context.target).toBeNull()
  expect([...context.existingKeys]).toEqual(["drena-bouake-1"])
  expect([...context.data.takenNames]).toEqual(["Bouake 1"])
})

test("une ligne valide a pour clé son slug et prévoit son public_id, son nom nettoyé et son slug", async () => {
  const { validate } = setup()
  const item = await validate({ name: "  San-Pédro  " })
  expect(item.isValid).toBe(true)
  expect(item.key).toBe("drena-san-pedro")
  expect(item.plan).toEqual({ publicId: expect.stringMatching(/^.{14}$/), name: "San-Pédro", slug: "drena-san-pedro" })
  expect((await validate({ name: "San-Pédro" })).plan?.publicId).not.toBe(item.plan?.publicId)
})

test.each([
  ["vide", { name: "" }, "blank", {}],
  ["d'espaces", { name: "   " }, "blank", {}],
  ["absent", {}, "blank", {}],
  ["trop long", { name: "M".repeat(81) }, "too_long", { max: 80 }],
  ["sans lettre", { name: "???" }, "no_latin_character", { value: "???" }],
])("DR-05 : un nom %s est en erreur à drenas[i].name", async (_title, root, code, params) => {
  const item = await setup().validate(root)
  expect(item.errors.map((error) => error.toH())).toEqual([{ path: "drenas[0].name", code, params }])
  expect([item.plan, item.key]).toEqual([null, null])
})

test("DR-05 : 80 caractères passent", async () => {
  expect((await setup().validate({ name: "M".repeat(80) })).isValid).toBe(true)
})

test("DR-05 par le moteur : chaque ligne invalide est en erreur à son chemin, rien n'est créé", async () => {
  const { run, inserted } = setup()
  const report = await run({ name: "" }, { name: "M".repeat(81) }, { name: "???" })
  expect(report).toMatchObject({
    status: "completed",
    counts: [3, 0, 0, 3],
    errors: [
      { path: "drenas[0].name", code: "blank" },
      { path: "drenas[1].name", code: "too_long" },
      { path: "drenas[2].name", code: "no_latin_character" },
    ],
  })
  expect(inserted).toEqual([])
})

test("DR-03 : une ligne dont le slug existe, en base ou plus haut, est ignorée et comptée", async () => {
  const { run, names } = setup(BOUAKE)
  const report = await run({ name: "Bouaké 1" }, { name: "Grand-Bassam" }, { name: "Grand Bassam" })
  expect(report).toEqual({ status: "completed", counts: [3, 1, 2, 0], details: {}, errors: [] })
  expect(names()).toEqual([["Grand-Bassam", "drena-grand-bassam"]])
})

test("DR-04 : un nom pris en base sous un autre slug est en erreur taken ; les autres lignes entrent", async () => {
  const { run, names } = setup({ name: "Abidjan Plateau", slug: "drena-abidjan-1" })
  const report = await run({ name: "Abidjan Plateau" }, { name: "Man" })
  expect(report.counts).toEqual([2, 1, 0, 1])
  expect(report.errors).toEqual([{ path: "drenas[0].name", code: "taken", params: { value: "Abidjan Plateau" } }])
  expect(names()).toEqual([["Man", "drena-man"]])
})

test("un nom en base dont le slug est celui de la ligne est un doublon, jamais taken", async () => {
  const item = await setup({ name: "Abidjan 1", slug: "drena-abidjan-1" }).validate({ name: "Abidjan 1" })
  expect([item.isValid, item.key]).toEqual([true, "drena-abidjan-1"])
})

test("write insère les lignes prévues et les compte, sans détail", async () => {
  const { adapter, validate, inserted } = setup()
  const items = [await validate({ name: "Korhogo" }), await validate({ name: "Odienné" })]
  expect(await adapter.write({ items, at: AT })).toEqual({ imported: 2, details: {} })
  expect(inserted).toEqual([{ rows: items.map(({ plan }) => plan), at: AT }])
})
