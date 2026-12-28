import { db } from "@lnclass/db"
import { inRollback } from "@lnclass/db/testing"
import { ImportError } from "@lnclass/domain/catalog/entities/import-error"
import { ImportFileReport } from "@lnclass/domain/catalog/entities/import-file-report"
import { ImportReport } from "@lnclass/domain/catalog/entities/import-report"
import { expect, test } from "vitest"
import { ImportReportRepository } from "#server/infrastructure/catalog/repositories/import-report-repository.ts"
import { at, contentAuthor, defined, importReport, later, row, testDatabase } from "./support.ts"

testDatabase()
const repository = new ImportReportRepository()
const hours = (count: number): Date => later(0, count)
const minutes = (count: number): Date => later(0, count / 60)
const NONE = { totalCount: 0, importedCount: 0, skippedCount: 0, errorCount: 0 }
const RUNNING = { ok: false, code: "conflict", errors: { kind: ["already_running"] } }

type Given = Partial<Parameters<ImportReportRepository["create"]>[0]>
const attempt = async (given: Given = {}) =>
  repository.create({ kind: "schools", checksumSha256: "a".repeat(64), importedById: (await contentAuthor()).id, at, ...given })
const report = async (given: Given = {}): Promise<ImportReport> => {
  const result = await attempt(given)
  if (!result.ok) throw new Error(result.code)
  return result.value
}
const stored = (id: number) => row("import_reports", id)

const NAME = "chargement-automatique-x.json"
const loaded = (digit: string, finished_at: Date, { name = NAME, status = "completed", imported = 1, errors = 0 } = {}) =>
  importReport({
    kind: "course_tree",
    status,
    checksum_sha256: digit.repeat(64),
    files: [{ name, byte_size: 1, status: "read" }],
    imported_count: imported,
    error_count: errors,
    total_count: imported + errors,
    finished_at,
  })

test(
  "lastLoadedChecksum rend l'empreinte du dernier chargement réussi de ce fichier",
  inRollback(async () => {
    await loaded("1", at)
    await loaded("2", hours(1))
    await loaded("3", hours(2), { name: "autre.json" })

    expect(await repository.lastLoadedChecksum({ kind: "course_tree", fileName: NAME })).toBe("2".repeat(64))
    expect(await repository.lastLoadedChecksum({ kind: "course_tree", fileName: "inconnu.json" })).toBeNull()
    expect(await repository.lastLoadedChecksum({ kind: "schools", fileName: NAME })).toBeNull()
  }),
)

test(
  "lastLoadedChecksum ignore un rapport sans élément écrit, avec une erreur, refusé ou échoué",
  inRollback(async () => {
    await loaded("1", at)
    await loaded("2", hours(1), { imported: 0 })
    await loaded("3", hours(2), { errors: 1, imported: 0 })
    await loaded("4", hours(3), { status: "rejected", imported: 0 })
    await loaded("5", hours(4), { status: "failed", imported: 0 })

    expect(await repository.lastLoadedChecksum({ kind: "course_tree", fileName: NAME })).toBe("1".repeat(64))
  }),
)

test(
  "crée un rapport en file, le retrouve par id et par public_id",
  inRollback(async () => {
    const importedById = (await contentAuthor()).id
    const created = await report({ importedById })

    expect(created).toBeInstanceOf(ImportReport)
    expect(created).toMatchObject({ kind: "schools", status: "queued", totalCount: 0, importedById, isRunning: true })
    expect(await repository.find({ id: created.id })).toEqual(created)
    expect((await repository.findByPublicId({ publicId: created.publicId }))?.id).toBe(created.id)
    expect(await repository.find({ id: 0 })).toBeNull()
    expect(await repository.findByPublicId({ publicId: "inconnu" })).toBeNull()
  }),
)

test(
  "un second rapport en cours du même type donne conflict ; un autre type passe",
  inRollback(async () => {
    await report()

    expect(await attempt({ checksumSha256: "b".repeat(64) })).toEqual(RUNNING)
    expect((await attempt({ kind: "course_tree" })).ok).toBe(true)
  }),
)

test(
  "la génération des classes a un rapport sans fichier ; une seconde en cours donne conflict (ADR-0056)",
  inRollback(async () => {
    const { id, kind, status } = await report({ kind: "classrooms", checksumSha256: null })

    expect([kind, status]).toEqual(["classrooms", "queued"])
    expect((await stored(id)).checksum_sha256).toBeNull()
    expect(await attempt({ kind: "classrooms", checksumSha256: null })).toEqual(RUNNING)
  }),
)

test(
  "failStale passe failed les rapports sans signe de vie depuis la limite, et eux seuls",
  inRollback(async () => {
    const since = (date: Date) => ({ started_at: date, updated_at: date })
    const stale = await importReport({ kind: "schools", status: "importing", ...since(minutes(-11)) })
    const fresh = await importReport({ kind: "drenas", status: "validating", ...since(minutes(-5)) })
    const other = await importReport({ kind: "exercises", status: "importing", ...since(hours(-2)) })

    expect(await repository.failStale({ kind: "schools", before: minutes(-10), at })).toBe(1)
    expect(await stored(stale.id)).toMatchObject({ status: "failed", finished_at: at })
    expect((await stored(fresh.id)).status).toBe("validating")
    expect((await stored(other.id)).status).toBe("importing")
    expect((await attempt()).ok).toBe(true)
  }),
)

test(
  "failStale juge sur la dernière avancée, pas sur le début",
  inRollback(async () => {
    const { id } = await importReport({
      kind: "school_codes",
      checksum_sha256: null,
      status: "importing",
      started_at: hours(-2),
      updated_at: hours(-2),
    })
    await repository.advance({ id, status: "importing", processedCount: 200 })
    expect(await repository.failStale({ kind: "school_codes", before: minutes(-10), at })).toBe(0)
    expect((await stored(id)).status).toBe("importing")

    await db()
      .updateTable("import_reports")
      .set({ updated_at: minutes(-11) })
      .where("id", "=", id)
      .execute()
    expect(await repository.failStale({ kind: "school_codes", before: minutes(-10), at })).toBe(1)
    expect((await stored(id)).status).toBe("failed")
  }),
)

test(
  "advance et finish ne touchent qu'un rapport encore en cours, et rendent false sinon",
  inRollback(async () => {
    const finish = (id: number, counts: Parameters<ImportReportRepository["finish"]>[0]["counts"]) =>
      repository.finish({ id, status: "completed", counts, details: {}, errors: [], at })
    const { id } = await importReport({
      kind: "school_codes",
      status: "failed",
      finished_at: at,
      processed_count: 7,
      updated_at: hours(-1),
    })

    expect(await repository.advance({ id, status: "importing", processedCount: 200 })).toBe(false)
    expect(await finish(id, { ...NONE, importedCount: 9 })).toBe(false)
    expect(await stored(id)).toMatchObject({ status: "failed", processed_count: 7, imported_count: 0, updated_at: hours(-1) })

    const running = (await importReport({ kind: "classroom_links", checksum_sha256: null, status: "importing" })).id
    expect(await repository.advance({ id: running, status: "importing", processedCount: 5 })).toBe(true)
    expect(await finish(running, NONE)).toBe(true)
    expect(await repository.advance({ id: running, status: "importing", processedCount: 6 })).toBe(false)
  }),
)

test(
  "failStale passe aussi failed un rapport resté en file au-delà de la limite",
  inRollback(async () => {
    const neverClaimed = await importReport({ kind: "schools", created_at: minutes(-11) })
    const waiting = await importReport({ kind: "drenas", created_at: minutes(-5) })

    expect(await repository.failStale({ kind: "schools", before: minutes(-10), at })).toBe(1)
    expect(await repository.failStale({ kind: "drenas", before: minutes(-10), at })).toBe(0)
    expect(await stored(neverClaimed.id)).toMatchObject({ status: "failed", finished_at: at })
    expect((await stored(waiting.id)).status).toBe("queued")
  }),
)

test(
  "claim ne prend un rapport en file qu'une fois",
  inRollback(async () => {
    const { id } = await report()

    expect([await repository.claim({ id, at }), await repository.claim({ id, at })]).toEqual([true, false])
    expect(await repository.find({ id })).toMatchObject({ status: "validating", startedAt: at })
  }),
)

test(
  "advance pose statut et progression, et la version quand elle est connue",
  inRollback(async () => {
    const { id } = await report()
    await repository.advance({ id, status: "validating", processedCount: 100, formatVersion: 1 })
    await repository.advance({ id, status: "importing", processedCount: 200 })

    expect(await repository.find({ id })).toMatchObject({ status: "importing", processedCount: 200, formatVersion: 1 })
  }),
)

test(
  "finish pose le bilan et relit les erreurs en entités",
  inRollback(async () => {
    const { id } = await report()
    const counts = { totalCount: 11, importedCount: 7, skippedCount: 2, errorCount: 2 }
    const errors = [
      new ImportError({ path: "schools[3].name", code: "blank" }),
      new ImportError({ path: "schools[7].type", code: "invalid_value", params: { value: "lycée" } }),
    ]

    expect(await repository.finish({ id, status: "completed", counts, details: { classrooms: 77 }, errors, at })).toBe(true)
    const found = defined(await repository.find({ id }))
    expect(found).toMatchObject({ status: "completed", ...counts, finishedAt: at, details: { classrooms: 77 }, isRunning: false })
    expect(found.importErrors).toEqual(errors)
  }),
)

const pending = (name: string, byteSize: number) => new ImportFileReport({ name, byteSize })

test(
  "garde les fichiers de l'envoi, puis leur bilan et le fichier de chaque erreur",
  inRollback(async () => {
    const { id, files: sent } = await report({ kind: "course_tree", files: [pending("a.json", 10), pending("b.json", 3)] })
    expect(sent.map(({ name, byteSize, status }) => [name, byteSize, status])).toEqual([
      ["a.json", 10, "pending"],
      ["b.json", 3, "pending"],
    ])

    const params = { expected: "lnclass.course-tree", received: "lnclass.schools" }
    const reason = new ImportError({ path: "$", code: "format_mismatch", params })
    const files = [
      new ImportFileReport({ name: "a.json", byteSize: 10, status: "read", imported: 2, skipped: 1, errors: 1 }),
      new ImportFileReport({ name: "b.json", byteSize: 3, status: "rejected", reason }),
    ]
    const errors = [new ImportError({ path: "courses[1].name", code: "blank", file: "a.json" })]
    const counts = { totalCount: 4, importedCount: 2, skippedCount: 1, errorCount: 1 }
    await repository.finish({ id, status: "completed", counts, details: {}, errors, at, files })

    const found = defined(await repository.find({ id }))
    expect(found.files).toEqual(files)
    expect(found.importErrors).toEqual(errors)
    expect((await stored(id)).import_errors).toEqual([{ path: "courses[1].name", code: "blank", params: {}, file: "a.json" }])
  }),
)

test(
  "finish sans fichiers garde ceux du rapport",
  inRollback(async () => {
    const { id } = await report({ kind: "course_tree", files: [pending("a.json", 10)] })
    await repository.finish({ id, status: "failed", counts: NONE, details: {}, errors: [], at })

    expect((await repository.find({ id }))?.files.map(({ name }) => name)).toEqual(["a.json"])
    expect((await report()).files).toEqual([])
  }),
)

test(
  "finish tronque à 1 000 erreurs, errorCount garde le vrai total",
  inRollback(async () => {
    const { id } = await report()
    const errors = Array.from({ length: 1001 }, (_, index) => new ImportError({ path: `schools[${index}].name`, code: "blank" }))
    await repository.finish({ id, status: "completed", counts: { ...NONE, totalCount: 1001, errorCount: 1001 }, details: {}, errors, at })

    const found = defined(await repository.find({ id }))
    expect([found.importErrors.length, found.errorCount, found.importErrors.at(-1)?.path]).toEqual([1000, 1001, "schools[999].name"])
  }),
)

test(
  "ADR-0096 : un rapport de régénération garde sa sélection, sans fichier, et rend son lancement",
  inRollback(async () => {
    const details = { selection: { drena: "abc" }, expected_count: 3 }
    const created = await report({ kind: "school_codes", checksumSha256: null, details })

    expect([created.kind, created.details, created.createdAt]).toEqual(["school_codes", details, at])
    expect((await repository.find({ id: created.id }))?.details).toEqual(details)
    expect((await attempt({ kind: "classroom_links", checksumSha256: null })).ok).toBe(true)
    expect(await attempt({ kind: "school_codes", checksumSha256: null })).toEqual(RUNNING)
  }),
)

test(
  "ADR-0096 : resume reprend un rapport pris par une tâche morte, jamais un rapport en file ni fini",
  inRollback(async () => {
    const { id } = await report()
    expect(await repository.resume({ id, at })).toBe(false)

    await repository.claim({ id, at })
    expect(await repository.resume({ id, at: hours(1) })).toBe(true)
    expect((await repository.find({ id }))?.startedAt).toEqual(hours(1))

    await repository.advance({ id, status: "importing", processedCount: 0 })
    expect(await repository.resume({ id, at })).toBe(true)

    await repository.finish({ id, status: "failed", counts: NONE, details: {}, errors: [], at })
    expect(await repository.resume({ id, at })).toBe(false)
  }),
)

// ADR-0123 §9 : un chargement automatique tué laisse son rapport « en cours » ; le suivant, qui tient le verrou, le passe failed.
test(
  "failRunningNamed ne passe failed qu'un rapport en cours du type, d'un seul fichier au bon préfixe",
  inRollback(async () => {
    const running = (status: string, names: string[], kind = "course_tree") =>
      importReport({ kind, status, files: names.map((name) => ({ name, byte_size: 1 })) })
    const fail = () => repository.failRunningNamed({ kind: "course_tree", prefix: "chargement-automatique-", at })
    const statuses = async (...reports: { id: number }[]) => {
      const found: string[] = []
      for (const { id } of reports) found.push((await stored(id)).status)
      return found
    }
    const done = await running("completed", ["chargement-automatique-tle-c-x.json"])
    const otherKind = await running("importing", ["chargement-automatique-a.json"], "drenas")
    for (const status of ["queued", "validating", "importing"]) {
      const orphan = await running(status, ["chargement-automatique-tle-c-x.json"])
      expect(await fail()).toEqual([orphan.public_id])
      expect(await stored(orphan.id)).toMatchObject({ status: "failed", finished_at: at })
    }
    const byHand = await running("importing", ["lecon.json"])
    expect(await fail()).toEqual([])
    expect(await statuses(byHand, done, otherKind)).toEqual(["importing", "completed", "importing"])

    await db().updateTable("import_reports").set({ status: "completed" }).where("id", "=", byHand.id).execute()
    const mixed = await running("importing", ["lecon.json", "chargement-automatique-x.json"])
    expect(await fail()).toEqual([])
    expect(await statuses(mixed)).toEqual(["importing"])
  }),
)
