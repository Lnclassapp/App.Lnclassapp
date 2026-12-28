import { join } from "node:path"
import type { ImportError } from "@lnclass/domain/catalog/entities/import-error"
import { expect, test } from "vitest"
import { ImportSchemaValidator } from "#server/infrastructure/catalog/repositories/import-schema-validator.ts"
import { RAILS_ROOT } from "#server/infrastructure/catalog/repositories/rails-root.ts"
import { FIXTURES } from "./support.ts"

const validator = new ImportSchemaValidator({ root: join(FIXTURES, "import_schemas") })
const reasons = (errors: readonly ImportError[]) => errors.map(({ path, code, params }) => [path, code, params.keyword])
const validate = async (document: unknown) => reasons(await validator.validate({ format: "fake", version: 1, document }))
const envelope = (schools: unknown[]) => ({ format: "lnclass.schools", version: 1, schools })

test("un document conforme ne donne aucune erreur", async () => {
  expect(await validate(envelope([{ name: "Lycée A" }]))).toEqual([])
})

test("chaque erreur est au chemin JSON du rapport ; un type porte son nom", async () => {
  expect(await validate(envelope([{ name: "A" }, {}, { name: 12 }]))).toEqual([
    ["schools[1].name", "schema", "required"],
    ["schools[2].name", "schema", "string"],
  ])
})

test("une clé manquante de l'enveloppe est notée à sa place, une enveloppe qui n'est pas un objet à la racine", async () => {
  expect((await validate({ format: "lnclass.schools", version: 1 })).map(([path]) => path)).toEqual(["schools"])
  expect((await validate([])).map(([path]) => path)).toEqual(["$"])
})

test.for([
  ["", "$"],
  ["/schools/12/type", "schools[12].type"],
  ["/courses/0/essentials/3/a~1b~0c", "courses[0].essentials[3].a/b~c"],
] as const)("traduit le pointeur « %s » en « %s »", ([pointer, path]) => {
  expect(ImportSchemaValidator.jsonPath(pointer)).toBe(path)
})

// Relevé sur json_schemer (Rails) : le contenu avant son objet, les clés en trop après les connues, un type multiple sans son nom.
test("sur le vrai schéma des leçons, les erreurs sortent dans l'ordre de Rails", async () => {
  const real = new ImportSchemaValidator()
  expect(real.root).toBe(join(RAILS_ROOT, "config/schemas"))
  const document = {
    extra: 1,
    format: "lnclass.course-tree",
    version: 3,
    courses: [{ intrus: 1, notions: [{ name: "", exercise: [3] }], name: 12, subtitle: 4 }],
  }
  expect(reasons(await real.validate({ format: "lnclass.course-tree", version: 3, document }))).toEqual([
    ["courses[0].name", "schema", "string"],
    ["courses[0].subtitle", "schema", "type"],
    ["courses[0].notions[0].name", "schema", "minLength"],
    ["courses[0].notions[0].exercise[0]", "schema", "object"],
    ["courses[0].notions[0].remember", "schema", "required"],
    ["courses[0].notions[0].method", "schema", "required"],
    ["courses[0].notions[0].example", "schema", "required"],
    ["courses[0].notions[0].pitfall", "schema", "required"],
    ["courses[0].intrus", "schema", "schema"],
    ["courses[0].level_name", "schema", "required"],
    ["courses[0].material_name", "schema", "required"],
    ["courses[0].exercises", "schema", "required"],
    ["extra", "schema", "schema"],
  ])
})
