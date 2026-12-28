import { expect, test } from "vitest"
import { ImportKind } from "../../../src/catalog/entities/import-kind.ts"
import type { TaxonomyRepositoryPort } from "../../../src/catalog/ports/taxonomy-repository-port.ts"
import { ClassroomPlan } from "../../../src/classroom/entities/classroom-plan.ts"
import type { ClassroomPlanRepositoryPort } from "../../../src/classroom/ports/classroom-plan-repository-port.ts"
import { Drena } from "../../../src/school/entities/drena.ts"
import { SchoolCode } from "../../../src/school/entities/school-code.ts"
import { ManageSchoolPolicy } from "../../../src/school/policies/manage-school-policy.ts"
import type { DrenaRepositoryPort } from "../../../src/school/ports/drena-repository-port.ts"
import { ImportSchools } from "../../../src/school/use-cases/import-schools.ts"
import { failure, success } from "../../../src/shared/result.ts"
import { FakeSchoolStore, FakeTransaction, referential, runImport, stub } from "../fakes.ts"

const AT = new Date("2026-09-25T12:00:00Z")
const ENVELOPE = "drena-abidjan-2"
const DRENAS = [
  new Drena({ id: 1, publicId: "d1", name: "Abidjan 2", slug: ENVELOPE }),
  new Drena({ id: 2, publicId: "d2", name: "Abidjan 1", slug: "drena-abidjan-1" }),
  new Drena({ id: 3, publicId: "d3", name: "Bouaké 1", slug: "drena-bouake-1" }),
]

function setup({ lookup, entries } = referential()) {
  const store = new FakeSchoolStore()
  const adapter = new ImportSchools({
    drenas: stub<DrenaRepositoryPort>({
      idsBySlug: async () => new Map(DRENAS.map(({ slug, id }) => [slug ?? "", id])),
      findBySlug: async ({ slug }) => DRENAS.find((drena) => drena.slug === slug) ?? null,
    }),
    schools: store.schools,
    classrooms: store.classroomRepository,
    taxonomy: stub<TaxonomyRepositoryPort>({ lookup: async () => lookup }),
    classroomPlan: stub<ClassroomPlanRepositoryPort>({ plan: async () => new ClassroomPlan({ entries }) }),
  })
  const validate = async (root: object, target: Drena | null = DRENAS[0] ?? null) =>
    adapter.validateRoot({ root, path: "schools[0]", context: await adapter.prepare({ target }) })
  const run = (schools: object[], envelope: object = { drena: ENVELOPE }) =>
    runImport(adapter, {
      kind: "schools",
      document: { format: "lnclass.schools", version: 1, ...envelope, schools },
      at: AT,
      transaction: new FakeTransaction(store.snapshot),
    })
  return { adapter, store, validate, run }
}
const errorPairs = (item: { errors: readonly { path: string; code: string }[] }) => item.errors.map(({ path, code }) => [path, code])
const lycee = (name: string, more: object = {}) => ({ name, type: "public", ...more })

test("le type et le droit sont ceux du registre ; valider n'écrit rien", async () => {
  const { validate, store } = setup()
  expect((await validate(lycee("Lycée Moderne"))).isValid).toBe(true)
  expect([store.rows, store.classrooms]).toEqual([[], []])
  expect(ImportSchools.POLICY).toBe(ManageSchoolPolicy)
  expect(ImportKind.fetch(ImportSchools.KIND).policy).toBeInstanceOf(ImportSchools.POLICY)
})

test("les noms de clés de l'ancienne application sont lus, la première clé présente l'emporte", async () => {
  const { validate } = setup()
  const old = await validate({ nom: "  Collège  Saint Viateur ", schoolsigle: "CSV", schoolstatus: "Inactive", schooltype: "privée" })
  expect(old.key).toBe(JSON.stringify([1, "college saint viateur"]))
  expect(old.plan?.school).toEqual({
    publicId: expect.stringMatching(/^.{14}$/),
    drenaId: 1,
    name: "Collège Saint Viateur",
    sigle: "CSV",
    schoolType: "private",
    cycle: "both",
    status: "inactive",
    nationalCode: null,
  })
  const both = await validate({ name: "Lycée A", nom: "Ignoré", sigle: "LA", status: "draft", statut: "active", type: "public" })
  expect(both.plan?.school).toMatchObject({ name: "Lycée A", sigle: "LA", status: "draft", schoolType: "public" })
  expect((await validate(lycee("Lycée B", { statut: "active" }))).plan?.school.status).toBe("active")
  expect((await validate(lycee("Lycée C"))).plan?.school.status).toBe("active")
  expect((await validate(lycee("Lycée D", { sigle: "  " }))).plan?.school.sigle).toBeNull()
})

test.each([
  ["public", "public"],
  ["Public", "public"],
  ["privée", "private"],
  ["Privée", "private"],
  ["privé", "private"],
  ["private", "private"],
  ["mixte", "mixed"],
  ["MIXTE", "mixed"],
  ["mixed", "mixed"],
])("le type « %s » est gardé %s", async (type, stored) => {
  expect((await setup().validate({ name: "Lycée", type })).plan?.school.schoolType).toBe(stored)
})

test.each([
  { name: "Collège Moderne" },
  { name: "COLLÉGE Moderne" },
  { name: "Lycée Moderne" },
  { name: "Lycée Moderne", cycle: "first" },
  { name: "Collège X", cycle: "First" },
  { name: "Collège X", cycle: "second" },
])("toute école importée reçoit les deux cycles : %j", async (root) => {
  expect((await setup().validate({ ...root, type: "public" })).plan?.school.cycle).toBe("both")
})

test("les valeurs invalides sont des erreurs de l'élément, à la clé canonique", async () => {
  const { validate } = setup()
  expect(errorPairs(await validate({ sigle: "X" }))).toEqual([
    ["schools[0].name", "blank"],
    ["schools[0].type", "blank"],
  ])
  expect(errorPairs(await validate({ nom: "  ", schooltype: "public" }))).toEqual([["schools[0].name", "blank"]])
  const item = await validate({ name: "L".repeat(151), schoolsigle: "S".repeat(21), schooltype: "semi-public", statut: "fermé" })
  expect(Object.fromEntries(item.errors.map(({ path, code, params }) => [path, { code, params }]))).toEqual({
    "schools[0].name": { code: "too_long", params: { max: 150 } },
    "schools[0].sigle": { code: "too_long", params: { max: 20 } },
    "schools[0].type": { code: "invalid_value", params: { value: "semi-public" } },
    "schools[0].status": { code: "invalid_value", params: { value: "fermé" } },
  })
  expect(item.plan).toBeNull()
})

test("la DRENA de l'élément l'emporte sur celle de l'enveloppe ; sans aucune, l'élément est en erreur", async () => {
  const { validate } = setup()
  expect((await validate(lycee("Lycée X", { drena: "drena-bouake-1" }))).plan?.school.drenaId).toBe(3)
  expect((await validate(lycee("Lycée X"))).plan?.school.drenaId).toBe(1)
  const unknown = await validate(lycee("Lycée X", { drena: "inconnue" }))
  expect(unknown.errors.map((error) => error.toH())).toEqual([
    { path: "schools[0].drena", code: "unknown_drena", params: { value: "inconnue" } },
  ])
  expect(errorPairs(await validate(lycee("Lycée X"), null))).toEqual([["schools[0].drena", "unknown_drena"]])
})

test("DR-09 : un élément qui cite drena-abidjan-1 y est importé ; abidjan-1, l'ancien slug, est inconnu", async () => {
  const { run, store } = setup()
  const roots = [
    lycee("Lycée Classique d'Abidjan", { drena: "drena-abidjan-1" }),
    lycee("Lycée Moderne du Plateau", { drena: "abidjan-1" }),
  ]
  const report = await run(roots, {})
  expect(report).toMatchObject({ status: "completed", counts: [2, 1, 0, 1] })
  expect(report.errors).toEqual([{ path: "schools[1].drena", code: "unknown_drena", params: { value: "abidjan-1" } }])
  expect(store.rows.map(({ name, drenaId }) => [name, drenaId])).toEqual([["Lycée Classique d'Abidjan", 2]])
})

test("la DRENA de l'enveloppe est facultative, mais inconnue elle rejette tout le fichier", async () => {
  const { adapter, run, store } = setup()
  expect(await adapter.resolveTarget({ document: {} })).toEqual(success(null))
  expect(await adapter.resolveTarget({ document: { drena: ENVELOPE } })).toEqual(success(DRENAS[0]))
  expect(await adapter.resolveTarget({ document: { drena: "inconnue" } })).toEqual(failure("not_found"))
  const report = await run([lycee("Lycée X")], { drena: "inconnue" })
  expect(report.status).toBe("rejected")
  expect(report.errors).toEqual([{ path: "drena", code: "unknown_target", params: { value: "inconnue" } }])
  expect(store.rows).toEqual([])
})

test("avec le référentiel de développement : 77 classes au public, 38 au privé et au mixte, collège compris", async () => {
  const { run, store } = setup()
  const report = await run([
    lycee("Lycée Moderne de Cocody", { sigle: "LMC" }),
    { name: "Lycée privé Les Lauriers", type: "privée" },
    { name: "Groupe Scolaire La Réussite", type: "mixte" },
    lycee("Collège Moderne de Cocody"),
  ])
  expect(report).toEqual({ status: "completed", counts: [4, 4, 0, 0], details: { classrooms_created: 230 }, errors: [] })
  expect(store.rows.map(({ name }) => store.classroomsOf(name ?? "").length)).toEqual([77, 38, 38, 77])
  expect(store.rows[0]).toMatchObject({ schoolType: "public", cycle: "both", status: "active", sigle: "LMC", drenaId: 1 })
  const names = store.classroomsOf("Lycée Moderne de Cocody").map(({ name }) => name)
  expect(names).toEqual(expect.arrayContaining(["6ème 1", "6ème 4", "2nde A 6", "1ère A1 6", "Tle D 3", "Tle D 6"]))
  expect(names).not.toContain("Tle C 3")
  expect(new Set(store.classroomsOf("Collège Moderne de Cocody").map(({ levelId }) => levelId))).toEqual(new Set([1, 2, 3, 4, 5, 6, 7]))
  expect(new Set(store.classrooms.map(({ schoolYear }) => schoolYear))).toEqual(new Set(["2026-2027"]))
  expect(new Set(store.classrooms.map(({ publicId }) => publicId)).size).toBe(230)
})

test("une 1ère sans série liée est sautée et comptée dans les détails", async () => {
  const { run, store } = setup(referential({ unlinked: ["1ere/a1", "1ere/a2", "1ere/c", "1ere/d"] }))
  const report = await run([lycee("Lycée Moderne"), lycee("Collège Moderne")])
  expect(report.details).toEqual({ classrooms_created: 53 + 53, skipped_levels: 2 })
  expect(store.classrooms.filter(({ levelId }) => levelId === 6)).toEqual([])
})

test("un couple de Tle qui n'est plus lié ne donne aucune classe et n'est pas compté : ce n'est pas une ligne du barème", async () => {
  const report = await setup(referential({ unlinked: ["tle/c"] })).run([lycee("Lycée Moderne")])
  expect(report.details).toEqual({ classrooms_created: 75 })
})

test("BC-04 : une série liée à la Tle après la reprise n'a pas de nombre au barème : aucune classe, comptée sautée", async () => {
  const { run, store } = setup(referential({ undefinedSeries: "E" }))
  expect((await run([lycee("Lycée Moderne")])).details).toEqual({ classrooms_created: 77, skipped_series: 1 })
  expect(store.classrooms.filter(({ seriesId }) => seriesId === 99)).toEqual([])
})

test("BC-06 : l'import lit le barème tel que l'équipe l'a laissé", async () => {
  const { lookup, entries } = referential()
  const sixths: Readonly<Record<string, number>> = { public: 6, private: 0 }
  const edited = entries.map((entry) => (entry.levelId === 1 ? { ...entry, count: sixths[entry.schoolType] ?? entry.count } : entry))
  const { run, store } = setup({ lookup, entries: edited })
  const report = await run([lycee("Lycée Moderne"), { name: "Lycée privé", type: "privée" }])
  expect(report.details).toEqual({ classrooms_created: 79 + 36 })
  const sixthsOf = (name: string) => store.classroomsOf(name).filter(({ levelId }) => levelId === 1).length
  expect([sixthsOf("Lycée Moderne"), sixthsOf("Lycée privé")]).toEqual([6, 0])
})

test("quand la base refuse les classes d'une école, cette école est en erreur et ne laisse aucune ligne", async () => {
  const { run, store } = setup()
  store.fragile = "Lycée Fragile"
  const report = await run([lycee("Lycée Solide"), lycee("Lycée Fragile"), { name: "Collège Solide", type: "privée" }])
  expect(report).toEqual({
    status: "completed",
    counts: [3, 2, 0, 1],
    details: { classrooms_created: 115 },
    errors: [{ path: "schools[1]", code: "write_failed", params: { exception: "Refused" } }],
  })
  expect(store.rows.map(({ name }) => name)).toEqual(["Lycée Solide", "Collège Solide"])
  expect(store.classrooms).toHaveLength(77 + 38)
})

test("les doublons de la base et du fichier sont ignorés et comptés ; l'école existante ne change pas", async () => {
  const { run, store } = setup()
  store.add({ name: "Lycée Moderne d'Angré", sigle: "OLD", schoolType: "private" })
  const before = { ...store.rows[0] }
  const report = await run([
    lycee("LYCEE moderne  d'Angre", { sigle: "NEW" }),
    { name: "Lycée Blaise Pascal", type: "privée" },
    lycee("lycée blaise pascal"),
  ])
  expect(report.counts).toEqual([3, 1, 2, 0])
  expect(store.rows[0]).toEqual(before)
  expect(store.classroomsOf("Lycée Moderne d'Angré")).toEqual([])
  expect(store.rows.map(({ name, schoolType }) => [name, schoolType])).toEqual([
    ["Lycée Moderne d'Angré", "private"],
    ["Lycée Blaise Pascal", "private"],
  ])
})

test("un fichier mêlé donne un rapport exact ; les éléments invalides ne laissent ni école ni classe", async () => {
  const { run, store } = setup()
  const roots = Array.from({ length: 11 }, (_, index) => ({
    name: `${index < 5 ? "Collège" : "Lycée"} Moderne ${index + 1}`,
    schoolsigle: `LM${index + 1}`,
    schoolstatus: "active",
    schooltype: ["public", "privée", "mixte"][index % 3],
  }))
  const altered = roots.map((root, index) => {
    if (index === 3) return { ...root, schooltype: "semi-public" }
    if (index === 6) return { ...root, name: "" }
    return index === 9 ? { ...roots[1] } : root
  })
  const report = await run(altered)
  expect(report).toMatchObject({ status: "completed", counts: [11, 8, 1, 2] })
  expect(errorPairs(report as Parameters<typeof errorPairs>[0])).toEqual([
    ["schools[3].type", "invalid_value"],
    ["schools[6].name", "blank"],
  ])
  expect(store.rows).toHaveLength(8)
  expect(store.named("Collège Moderne 4")).toBeUndefined()
  const expected = store.rows.reduce((sum, { schoolType }) => sum + (schoolType === "public" ? 77 : 38), 0)
  expect(store.classrooms).toHaveLength(expected)
  expect(report.details).toEqual({ classrooms_created: expected })
})

test("CE-10 : chaque école importée reçoit son code valide, distinct des codes déjà pris, dont l'ensemble est complété", async () => {
  const { run, store } = setup()
  store.add({ name: "Lycée déjà là", schoolCode: "k7m4qz" })
  const report = await run([lycee("Lycée A"), { name: "Lycée B", type: "privée" }, lycee("Collège C")])
  expect(report.status).toBe("completed")
  const codes = store.rows.map(({ schoolCode }) => schoolCode ?? "")
  expect(codes.every(SchoolCode.isValid)).toBe(true)
  expect(new Set(codes).size).toBe(4)
  expect(store.takenCodes).toEqual(new Set(codes))
})

test("CP-09 : le code national, facultatif, est gardé ; mal formé ou déjà pris, en base ou plus haut, la ligne est en erreur", async () => {
  const { run, store } = setup()
  store.add({ name: "Lycée déjà là", nationalCode: "111111" })
  const report = await run([
    lycee("Lycée A", { national_code: "012 345" }),
    lycee("Lycée B", { national_code: 23_456 }),
    lycee("Lycée C", { national_code: "12345" }),
    lycee("Lycée D", { national_code: "111111" }),
    lycee("Lycée E", { national_code: "012345" }),
    lycee("Lycée F"),
  ])
  expect(report.counts).toEqual([6, 3, 0, 3])
  expect(errorPairs(report as Parameters<typeof errorPairs>[0])).toEqual([
    ["schools[2].national_code", "invalid_value"],
    ["schools[3].national_code", "national_code_taken"],
    ["schools[4].national_code", "national_code_taken"],
  ])
  expect(store.rows.slice(1).map(({ name, nationalCode }) => [name, nationalCode])).toEqual([
    ["Lycée A", "012345"],
    ["Lycée B", "023456"],
    ["Lycée F", null],
  ])
})
