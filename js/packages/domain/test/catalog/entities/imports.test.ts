import { describe, expect, it } from "vitest"
import { ImportContext } from "../../../src/catalog/entities/import-context.ts"
import { ImportError } from "../../../src/catalog/entities/import-error.ts"
import { ImportFileReport } from "../../../src/catalog/entities/import-file-report.ts"
import { ImportItem } from "../../../src/catalog/entities/import-item.ts"
import { ImportReport, type ImportStatus } from "../../../src/catalog/entities/import-report.ts"

it("ImportContext : cible, clés existantes et référentiels de l'adaptateur", () => {
  const existingKeys = new Set([JSON.stringify([1, "svt"])])
  const context = new ImportContext({ target: null, existingKeys, data: { lookup: "lookup" } })
  expect([context.target, context.data.lookup, context.existingKeys.has('[1,"svt"]')]).toEqual([null, "lookup", true])
})

describe("ImportError", () => {
  it("est localisée par son chemin JSON, avec ses paramètres", () => {
    const error = new ImportError({ path: "schools[412].type", code: "invalid_value", params: { value: "privee" } })
    expect([error.code, error.params, error.isBlocking]).toEqual(["invalid_value", { value: "privee" }, false])
    expect(new ImportError({ path: "$", code: "json_invalid" }).params).toEqual({})
  })

  it.each([
    ["version_unsupported", true],
    ["format_retired", true],
    ["taken", false],
    ["no_latin_character", false],
  ])("%s rejette tout le fichier : %s", (code, isBlocking) => expect(new ImportError({ path: "$", code }).isBlocking).toBe(isBlocking))

  it("41 motifs, un motif hors liste lève", () => {
    expect(ImportError.CODES).toHaveLength(41)
    expect(() => new ImportError({ path: "$", code: "oops" })).toThrow(RangeError)
  })

  it("le fichier est facultatif, et absent de la forme écrite quand il est inconnu", () => {
    const single = new ImportError({ path: "courses[1].material_name", code: "unknown_material" })
    expect(single.toH()).toStrictEqual({ path: "courses[1].material_name", code: "unknown_material", params: {} })
    const multiple = new ImportError({ path: "courses[0]", code: "duplicate_in_files", params: { other: "b.json" }, file: "a.json" })
    expect([multiple.toH().file, multiple.isBlocking]).toEqual(["a.json", false])
  })
})

describe("ImportFileReport", () => {
  it("un fichier en attente n'a ni motif ni compteur", () => {
    const { status, reason, imported, skipped, errors, isRejected } = new ImportFileReport({ name: "a.json", byteSize: 12 })
    expect([status, reason, imported, skipped, errors, isRejected]).toEqual(["pending", null, 0, 0, 0, false])
  })

  it("un fichier refusé porte son motif", () => {
    const reason = new ImportError({ path: "$", code: "json_invalid" })
    const file = new ImportFileReport({ name: "a.json", byteSize: 12, status: "rejected", reason })
    expect([file.isRejected, file.reason?.code]).toEqual([true, "json_invalid"])
  })

  it("un statut hors liste lève", () =>
    expect(() => new ImportFileReport({ name: "a.json", byteSize: 1, status: "done" })).toThrow(RangeError))

  it("deux fichiers du même nom restent distincts, numérotés dans l'ordre d'envoi", () =>
    expect(ImportFileReport.displayNames(["cours.json", "a.json", "cours.json", "cours.json"])).toEqual([
      "cours.json",
      "a.json",
      "cours.json (2)",
      "cours.json (3)",
    ]))
})

it("ImportItem : invalide dès une erreur", () => {
  const item = new ImportItem({ path: "schools[0]", key: "1", plan: { name: "Lycée Moderne" } })
  expect([item.isValid, item.errors]).toEqual([true, []])
  const refused = new ImportItem({ path: "schools[1]", errors: [new ImportError({ path: "schools[1].name", code: "blank" })] })
  expect([refused.isValid, refused.plan]).toEqual([false, null])
})

it("ImportReport : en cours tant qu'il n'est ni terminé, ni rejeté, ni en échec", () => {
  const isRunning = (status: ImportStatus) =>
    new ImportReport({
      ...{ id: 1, publicId: "r", kind: "schools", status, formatVersion: 1, details: {}, importErrors: [], importedById: 2 },
      ...{ totalCount: 0, importedCount: 0, skippedCount: 0, errorCount: 0, processedCount: 0, startedAt: null, finishedAt: null },
    }).isRunning
  expect(ImportReport.STATUSES).toEqual(["queued", "validating", "importing", "completed", "rejected", "failed"])
  expect(ImportReport.STATUSES.filter(isRunning)).toEqual(["queued", "validating", "importing"])
})
