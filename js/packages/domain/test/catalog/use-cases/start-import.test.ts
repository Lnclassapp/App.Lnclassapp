import { beforeEach, describe, expect, it } from "vitest"
import { ImportUploadInput, Upload } from "../../../src/catalog/dtos/import-upload-input.ts"
import type { ImportFileReport } from "../../../src/catalog/entities/import-file-report.ts"
import { ImportKind } from "../../../src/catalog/entities/import-kind.ts"
import { ImportReport } from "../../../src/catalog/entities/import-report.ts"
import type { ImportFileStorePort } from "../../../src/catalog/ports/import-file-store-port.ts"
import type { ImportReportRepositoryPort } from "../../../src/catalog/ports/import-report-repository-port.ts"
import { StartImport } from "../../../src/catalog/use-cases/start-import.ts"
import type { Actor } from "../../../src/identity/entities/actor.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { failure, success } from "../../../src/shared/result.ts"
import { FakeTransaction, secondsAfter, stub, teacher, team } from "../../school/fakes.ts"
import { codeOf, importReport, NOW, okValue, outcome } from "../fakes.ts"

const JSON_FILE = '{"format":"lnclass.schools"}'
const RUNNING = ["queued", "validating", "importing"]
const upload = (filename: string, content = JSON_FILE) => new Upload({ content: Buffer.from(content), filename })

describe("StartImport", () => {
  let stored: ImportReport[]
  let createdFiles: readonly ImportFileReport[]
  let staleBefore: Date | null
  let attached: unknown[]
  let enqueued: unknown[]
  let finished: unknown[]
  let transaction: FakeTransaction

  beforeEach(() => {
    stored = []
    createdFiles = []
    staleBefore = null
    attached = []
    enqueued = []
    finished = []
    transaction = new FakeTransaction()
  })

  type Options = { actor?: Actor | null; kind?: string; files?: Upload[]; queueAccepts?: boolean }
  const start = ({ actor = team("content"), kind = "schools", files = [upload("ecoles.json")], queueAccepts = true }: Options = {}) => {
    // Un seul import en cours par type, comme l'index partiel ; failStale libère un rapport bloqué.
    const reports = stub<ImportReportRepositoryPort>({
      failStale: async ({ kind: staleKind, before, at }) => {
        staleBefore = before
        const isStale = (report: ImportReport) =>
          report.kind === staleKind && RUNNING.includes(report.status) && report.startedAt !== null && report.startedAt < before
        const failed = stored.filter(isStale).length
        stored = stored.map((report) => (isStale(report) ? new ImportReport({ ...report, status: "failed", finishedAt: at }) : report))
        return failed
      },
      create: async (input) => {
        if (stored.some((report) => report.kind === input.kind && RUNNING.includes(report.status))) {
          return failure("conflict", { kind: ["already_running"] })
        }
        createdFiles = input.files ?? []
        const report = importReport({ id: stored.length + 1, kind: input.kind, importedById: input.importedById })
        stored.push(report)
        return success(report)
      },
      finish: async ({ id, status, errors, at }) => {
        finished.push([id, status, errors.map(({ code }) => code), at])
        return true
      },
    })
    const store = stub<ImportFileStorePort>({
      attach: async ({ reportId, files: sent }) => {
        attached.push(reportId, ...sent.flatMap(({ content, filename }) => [Buffer.from(content).toString(), filename]))
      },
    })
    const queue = {
      enqueue: async (input: { kind: string; reportId: number }) => {
        if (queueAccepts) enqueued.push(input)
        return queueAccepts
      },
    }
    return new StartImport({ reports, files: store, queue, transaction, clock: fixedClock(NOW) }).call({
      actor,
      dto: new ImportUploadInput({ kind, files }),
    })
  }

  it("crée le rapport queued, stocke le fichier dans la transaction, puis met la tâche du type en file", async () => {
    const report = okValue(await start())

    expect([report.status, report.kind, report.importedById]).toEqual(["queued", "schools", 7])
    expect(attached).toEqual([1, JSON_FILE, "ecoles.json"])
    expect(enqueued).toEqual([{ kind: "schools", reportId: 1 }])
    expect(transaction.calls).toBe(1)
  })

  it("ADR-0068 : plusieurs fichiers : un rapport, leurs noms distincts et leurs tailles, stockés dans l'ordre d'envoi", async () => {
    const files = [upload("cours.json", "{}"), upload("cours.json", "[1]")]

    expect(outcome(await start({ kind: "course_tree", files }))).toBe("ok")
    expect(createdFiles.map(({ name, byteSize, status }) => [name, byteSize, status])).toEqual([
      ["cours.json", 2, "pending"],
      ["cours.json (2)", 3, "pending"],
    ])
    expect(attached).toEqual([1, "{}", "cours.json", "[1]", "cours.json"])
  })

  it("un acteur hors de l'équipe est refusé, sans rien créer", async () => {
    for (const actor of [teacher(), null]) expect(codeOf(await start({ actor }))).toBe("forbidden")
    expect(stored).toEqual([])
  })

  it("20 Mo et un octet donnent invalid avec too_large, sans rien créer", async () => {
    const files = [upload("ecoles.json", "x".repeat(ImportKind.MAX_BYTES + 1))]

    expect(outcome(await start({ files }))).toEqual(["invalid", { files: [{ code: "too_large", filename: "ecoles.json", count: 20 }] }])
    expect([stored, enqueued]).toEqual([[], []])
  })

  it("un second import du même type en cours donne conflict, sans fichier ni tâche", async () => {
    stored = [importReport({ status: "importing", startedAt: secondsAfter(NOW, -5 * 60) })]

    expect(outcome(await start())).toEqual(["conflict", { kind: ["already_running"] }])
    expect([attached, enqueued]).toEqual([[], []])
    expect(outcome(await start({ kind: "course_tree" }))).toBe("ok")
  })

  it("un rapport bloqué depuis 11 minutes passe failed et libère le type : la limite est de 10 minutes", async () => {
    stored = [importReport({ status: "importing", startedAt: secondsAfter(NOW, -11 * 60) })]

    expect(outcome(await start())).toBe("ok")
    expect([stored[0]?.status, stored[0]?.finishedAt]).toEqual(["failed", NOW])
    expect(staleBefore).toEqual(secondsAfter(NOW, -10 * 60))
  })

  it("une tâche que la file refuse : rapport failed avec son motif, unavailable", async () => {
    expect(await start({ queueAccepts: false })).toEqual(failure("unavailable"))
    expect(finished).toEqual([[1, "failed", ["not_enqueued"], NOW]])
  })
})
