import { beforeEach, describe, expect, it } from "vitest"
import { ImportError } from "../../../src/catalog/entities/import-error.ts"
import { FakeTransaction, teacher } from "../../school/fakes.ts"
import { codeOf, FakeImporter, FakeRunReports, first, okValue, runEngine } from "../fakes.ts"

const names = (count: number, prefix = "Lycée") => Array.from({ length: count }, (_, index) => `${prefix} ${index}`)
const schools = (list: readonly string[], { drena = "drena-abidjan-2", ...changes }: Record<string, unknown> = {}) => ({
  format: "lnclass.schools",
  version: 1,
  drena,
  schools: list.map((name) => ({ name })),
  ...changes,
})
const schemaError = (path: string) => new ImportError({ path, code: "schema", params: { keyword: "maxLength" } })
const counts = (totalCount: number, importedCount: number, skippedCount: number, errorCount: number) => ({
  totalCount,
  importedCount,
  skippedCount,
  errorCount,
})

describe("RunImport", () => {
  let reports: FakeRunReports
  let adapter: FakeImporter
  let transaction: FakeTransaction

  beforeEach(() => {
    reports = new FakeRunReports()
    adapter = new FakeImporter()
    transaction = new FakeTransaction()
  })

  type Options = Pick<Parameters<typeof runEngine>[0], "schemaErrors" | "actor">
  const read = (files: readonly (readonly [string, unknown])[], options: Options = {}) => {
    const contents = files.map(([name, document]) => ({
      name,
      content: typeof document === "string" ? document : JSON.stringify(document),
    }))
    return runEngine({ adapter, reports, files: contents, transaction, ...options })
  }
  /** Le nom stocké (« fichier.json ») n'est pas celui du rapport (« ecoles.json ») : c'est le second qui s'affiche. */
  const run = (document: unknown, options: Options = {}) => read([["fichier.json", document]], options)
  const runFiles = (...files: (readonly [string, unknown])[]) => {
    reports = new FakeRunReports({ names: files.map(([name]) => name) })
    return read(files)
  }
  const errors = () => reports.report.importErrors
  const paths = () => errors().map(({ path, code }) => [path, code])
  const triples = () => errors().map(({ file, path, code }) => [file, path, code])
  const lines = () =>
    reports.finished?.files?.map(({ name, status, reason, imported, skipped, errors: count }) => [
      name,
      status,
      reason?.code ?? null,
      imported,
      skipped,
      count,
    ])

  it("passe de queued à completed, écrit ses éléments et journalise import.run", async () => {
    const { result, audit } = await run(schools(["Lycée A", "Collège B"]))

    expect(okValue(result)?.status).toBe("completed")
    expect(adapter.written).toEqual(["Lycée A", "Collège B"])
    expect(reports.finished).toMatchObject({ counts: counts(2, 2, 0, 0), details: { classrooms: 4 } })
    expect(reports.advances).toEqual([
      ["validating", 0, 1],
      ["importing", 0, null],
      ["importing", 2, null],
    ])
    expect(audit).toMatchObject([
      {
        action: "import.run",
        actorId: 7,
        subjectType: "ImportReport",
        subjectId: 1,
        metadata: { kind: "schools", status: "completed", total_count: 2, imported_count: 2, skipped_count: 0, error_count: 0 },
      },
    ])
  })

  it("un fichier mixte donne un rapport exact : 7 importés, 2 en erreur avec leur chemin, 2 doublons", async () => {
    adapter = new FakeImporter({ existing: ["Lycée Moderne de Cocody"] })
    const list = ["Lycée A", "Lycée B", "", "Lycée C", "Lycée D", "lycee  moderne de COCODY", "Lycée E", "LYCÉE A"]
    await run(schools([...list, "Lycée F", "Lycée G", "Lycée H"]), { schemaErrors: [schemaError("schools[4].name")] })

    expect(reports.finished).toMatchObject({ status: "completed", counts: counts(11, 7, 2, 2) })
    expect(paths()).toEqual([
      ["schools[2].name", "blank"],
      ["schools[4].name", "schema"],
    ])
    expect(adapter.written).toEqual(["A", "B", "C", "E", "F", "G", "H"].map((letter) => `Lycée ${letter}`))
  })

  it.each<[string, string, unknown, ImportError[]?]>([
    ["json_invalid", "$", "{ pas du JSON"],
    ["format_mismatch", "format", schools(["Lycée A"], { format: "lnclass.course-tree" })],
    ["version_unsupported", "version", schools(["Lycée A"], { version: 2 })],
    ["version_unsupported", "version", JSON.stringify(schools(["Lycée A"])).replace('"version":1', '"version": 1.0')],
    ["schema", "drena", schools(["Lycée A"]), [schemaError("drena")]],
    ["unknown_target", "drena", schools(["Lycée A"], { drena: "inconnue" })],
    ["too_many_roots", "schools", schools(names(5_001))],
  ])("le rejet en bloc %s finit rejected, sans aucune écriture", async (code, path, document, schemaErrors = []) => {
    const { result, audit } = await run(document, { schemaErrors })

    expect(okValue(result)?.status).toBe("rejected")
    expect(paths()).toEqual([[path, code]])
    expect(reports.finished?.counts).toEqual(counts(0, 0, 0, 0))
    expect(audit.map(({ metadata }) => metadata?.status)).toEqual(["rejected"])
    expect(adapter.writes).toBe(0)
  })

  // Le rapport dit quel format il a reçu, s'il est un texte, pour que l'écran nomme le bon import.
  it.each([
    ["une liste", [{ name: "Lycée A" }], { expected: "lnclass.schools" }],
    ["un autre format", schools(["Lycée A"], { format: "lnclass.drenas" }), { expected: "lnclass.schools", received: "lnclass.drenas" }],
    ["un format qui n'est pas un texte", schools(["Lycée A"], { format: 12 }), { expected: "lnclass.schools" }],
  ])("format refusé : %s", async (_, document, params) => {
    await run(document)

    expect(errors().map((error) => [error.path, error.code, error.params])).toEqual([["format", "format_mismatch", params]])
  })

  it("un lot refusé par la base est rejoué élément par élément : un seul élément en write_failed", async () => {
    adapter = new FakeImporter({ refused: ["Lycée 42"] })
    await run(schools(names(150)))

    expect(reports.finished?.counts).toEqual(counts(150, 149, 0, 1))
    expect(paths()).toEqual([["schools[42]", "write_failed"]])
    expect(transaction.attempts).toBe(1 + 100 + 1)
    expect(reports.advances.slice(-2)).toEqual([
      ["importing", 100, null],
      ["importing", 150, null],
    ])
  })

  it("1 001 éléments en erreur : 1 000 erreurs gardées, errorCount vaut 1 001 ; la progression avance par 100", async () => {
    await run(schools(Array(1_001).fill("")))

    expect([reports.report.errorCount, errors().length]).toEqual([1_001, 1_000])
    expect(reports.advances.slice(1, 11)).toEqual(names(10).map((_, index) => ["validating", (index + 1) * 100, null]))
  })

  it("un rôle retiré depuis le téléversement fait échouer l'import sans lire le fichier", async () => {
    const { result, reads, audit } = await run(schools(["Lycée A"]), { actor: teacher() })

    expect(codeOf(result)).toBe("forbidden")
    expect([reports.report.status, reads, audit]).toEqual(["failed", 0, []])
  })

  it("un rapport déjà pris par une autre tâche ne fait rien", async () => {
    reports = new FakeRunReports({ status: "validating" })
    const { result, reads } = await run(schools(["Lycée A"]))

    expect([codeOf(result), reports.finished, reads]).toEqual(["conflict", null, 0])
  })

  // Ruby lève sur une chaîne qui n'est pas en UTF-8 : un fichier en Windows-1252 n'écrit pas « Lyc�e ».
  it("un fichier lisible qui n'est pas en UTF-8 fait échouer l'import, sans rien écrire ; illisible, il est refusé", async () => {
    const malformed = (content: string) =>
      runEngine({ adapter, reports, transaction, files: [{ name: "ecoles.json", content, malformed: true }] })
    await expect(malformed(JSON.stringify(schools(["Lyc\uFFFDe"])))).rejects.toThrow("UTF-8")
    expect([reports.finished?.status, adapter.writes]).toEqual(["failed", 0])

    reports = new FakeRunReports()
    await malformed("\uFFFD\uFFFD{")
    expect(paths()).toEqual([["$", "json_invalid"]])
  })

  it("une panne imprévue passe le rapport failed avec ce qui était déjà écrit, puis remonte", async () => {
    adapter = new FakeImporter({ exploding: ["Lycée 120"] })

    await expect(run(schools(names(150)))).rejects.toThrow("panne imprévue sur Lycée 120")
    expect(reports.finished).toMatchObject({ status: "failed", counts: counts(100, 100, 0, 0) })
  })

  it("IM-02 : un seul fichier garde ses chemins d'erreur sans nom de fichier, et reçoit sa ligne de bilan", async () => {
    await run(schools(["Lycée A", "", "Lycée A"]))

    expect(triples()).toEqual([[null, "schools[1].name", "blank"]])
    expect(lines()).toEqual([["ecoles.json", "read", null, 1, 1, 1]])
  })

  it("IM-01, IM-08 : plusieurs fichiers forment un seul import, un bilan par fichier et des erreurs qui le nomment", async () => {
    const { result } = await runFiles(["a.json", schools(["Lycée A", "Lycée B"])], ["b.json", schools(["", "Lycée C"])])

    expect(okValue(result)?.status).toBe("completed")
    expect(adapter.written).toEqual(["Lycée A", "Lycée B", "Lycée C"])
    expect(reports.finished?.counts).toEqual(counts(4, 3, 0, 1))
    expect(triples()).toEqual([["b.json", "schools[0].name", "blank"]])
    expect(lines()).toEqual([
      ["a.json", "read", null, 2, 0, 0],
      ["b.json", "read", null, 1, 0, 1],
    ])
    expect(reports.advances).toEqual([
      ["validating", 0, 1],
      ["importing", 0, null],
      ["importing", 3, null],
    ])
  })

  it("IM-03 : un fichier illisible et un fichier d'un autre format sont refusés seuls ; les autres sont importés", async () => {
    await runFiles(
      ["a.json", schools(["Lycée A"])],
      ["b.json", "{ pas du JSON"],
      ["c.json", schools(["Lycée C"], { format: "lnclass.essentials" })],
      ["d.json", schools(["Lycée D"], { version: 2 })],
    )

    expect(adapter.written).toEqual(["Lycée A"])
    expect(reports.finished).toMatchObject({ status: "completed", counts: counts(1, 1, 0, 0) })
    expect(triples()).toEqual([
      ["b.json", "$", "json_invalid"],
      ["c.json", "format", "format_mismatch"],
      ["d.json", "version", "version_unsupported"],
    ])
    expect(lines()).toEqual([
      ["a.json", "read", null, 1, 0, 0],
      ["b.json", "rejected", "json_invalid", 0, 0, 0],
      ["c.json", "rejected", "format_mismatch", 0, 0, 0],
      ["d.json", "rejected", "version_unsupported", 0, 0, 0],
    ])
    expect(reports.finished?.files?.[2]?.reason).toMatchObject({
      path: "$",
      file: null,
      params: { expected: "lnclass.schools", received: "lnclass.essentials" },
    })
  })

  it("IM-04 : si tous les fichiers sont refusés, l'import est rejeté et rien n'est écrit", async () => {
    const { result, audit } = await runFiles(["a.json", "nope"], ["b.json", [1]])

    expect(okValue(result)?.status).toBe("rejected")
    expect(adapter.writes).toBe(0)
    expect(triples()).toEqual([
      ["a.json", "$", "json_invalid"],
      ["b.json", "format", "format_mismatch"],
    ])
    expect(reports.finished?.files?.map(({ status }) => status)).toEqual(["rejected", "rejected"])
    expect(audit.map(({ metadata }) => metadata?.status)).toEqual(["rejected"])
  })

  it("une cible inconnue refuse son fichier seul", async () => {
    await runFiles(["a.json", schools(["Lycée A"])], ["b.json", schools(["Lycée B"], { drena: "inconnue" })])

    expect(adapter.written).toEqual(["Lycée A"])
    expect(triples()).toEqual([["b.json", "drena", "unknown_target"]])
  })

  // IM-05 : le même élément dans deux fichiers n'est écrit dans aucun ; en base ou dans un même fichier, il est ignoré.
  it("un élément présent dans deux fichiers est en erreur dans chacun, et nomme l'autre fichier", async () => {
    adapter = new FakeImporter({ existing: ["Lycée Base"] })
    await runFiles(
      ["x.json", schools(["Lycée Commun", "Lycée Base", "Lycée X", "Lycée X"])],
      ["y.json", schools(["lycee commun", "Lycée Base", "Lycée Y"])],
    )

    expect(adapter.written).toEqual(["Lycée X", "Lycée Y"])
    expect(triples()).toEqual([
      ["x.json", "schools[0]", "duplicate_in_files"],
      ["y.json", "schools[0]", "duplicate_in_files"],
    ])
    expect(errors().map(({ params }) => params)).toEqual([{ other: "y.json" }, { other: "x.json" }])
    expect(lines()).toEqual([
      ["x.json", "read", null, 1, 2, 1],
      ["y.json", "read", null, 1, 1, 1],
    ])
    expect(reports.finished?.counts).toEqual(counts(7, 2, 3, 2))
  })

  it("l'ordre des fichiers ne change pas le résultat", async () => {
    await runFiles(["y.json", schools(["Lycée Y", "Lycée Commun"])], ["x.json", schools(["Lycée Commun", "Lycée X"])])

    expect(adapter.written).toEqual(["Lycée Y", "Lycée X"])
    expect(triples()).toEqual([
      ["y.json", "schools[1]", "duplicate_in_files"],
      ["x.json", "schools[0]", "duplicate_in_files"],
    ])
  })

  it("IM-06 : le plafond d'éléments vaut pour tout l'envoi ; un fichier refusé n'y compte pas", async () => {
    const { result } = await runFiles(["a.json", schools(names(2_500, "A"))], ["b.json", schools(names(2_501, "B"))], ["c.json", "nope"])

    expect(okValue(result)?.status).toBe("rejected")
    expect(triples()).toEqual([[null, "schools", "too_many_roots"]])
    expect(first(errors()).params).toEqual({ max: 5_000, count: 5_001 })
    expect(adapter.writes).toBe(0)
  })

  it("un lot refusé par la base, rejoué, attribue son write_failed au fichier de l'élément", async () => {
    adapter = new FakeImporter({ refused: ["Lycée B"] })
    await runFiles(["a.json", schools(["Lycée A"])], ["b.json", schools(["Lycée B"])])

    expect(triples()).toEqual([["b.json", "schools[0]", "write_failed"]])
    expect(lines()).toEqual([
      ["a.json", "read", null, 1, 0, 0],
      ["b.json", "read", null, 0, 0, 1],
    ])
  })
})
