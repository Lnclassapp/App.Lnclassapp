import { expect, test } from "vitest"
import { ImportReport } from "../../../src/catalog/entities/import-report.ts"
import type { ImportQueuePort } from "../../../src/catalog/ports/import-queue-port.ts"
import type { ImportReportRepositoryPort } from "../../../src/catalog/ports/import-report-repository-port.ts"
import type { ClassroomRepositoryPort } from "../../../src/classroom/ports/classroom-repository-port.ts"
import type { Actor } from "../../../src/identity/entities/actor.ts"
import { CodeRegenerationInput } from "../../../src/school/dtos/code-regeneration-input.ts"
import { SchoolSelection } from "../../../src/school/dtos/school-selection.ts"
import { RegenerateCodesInBulkPolicy } from "../../../src/school/policies/regenerate-codes-in-bulk-policy.ts"
import type { SchoolRepositoryPort } from "../../../src/school/ports/school-repository-port.ts"
import { StartCodeRegeneration } from "../../../src/school/use-cases/start-code-regeneration.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { failure, success } from "../../../src/shared/result.ts"
import { direction, stub, teacher, team } from "../fakes.ts"

const NOW = new Date("2026-10-16T12:00:00Z")
/** Dix minutes sans signe de vie (ADR-0039). */
const STALE = { before: new Date("2026-10-16T11:50:00Z"), at: NOW }
const ABIDJAN = { drena: "abidjan-1" }
type Details = { selection: Record<string, unknown>; expected_count: number }
type Options = {
  actor?: Actor | null
  target?: string
  selection?: Record<string, unknown>
  typedCount?: string | null
  currentYearOnly?: string
  /** Un genre dont une régénération tourne déjà. */
  running?: string
  queueAccepts?: boolean
  schoolsCount?: number
}

async function start(options: Options = {}) {
  const { actor = team(), target = "school_codes", selection = ABIDJAN, typedCount = null, currentYearOnly = "1" } = options
  const { running, queueAccepts = true, schoolsCount = 214 } = options
  const created: Parameters<ImportReportRepositoryPort["create"]>[0][] = []
  const finished: unknown[] = []
  const stale: unknown[] = []
  const enqueued: unknown[] = []
  const counted: unknown[] = []
  const useCase = new StartCodeRegeneration({
    reports: stub<ImportReportRepositoryPort>({
      async failStale(input) {
        stale.push(input)
        return 0
      },
      async finish({ errors, ...input }) {
        finished.push({ ...input, errors: errors.map(({ path, code }) => [path, code]) })
        return true
      },
      async create(input) {
        if (input.kind === running) return failure("conflict", { kind: ["already_running"] })
        created.push(input)
        const counts = { totalCount: 0, importedCount: 0, skippedCount: 0, errorCount: 0, processedCount: 0 }
        const { kind, importedById, at, details = {} } = input
        const attributes = { id: 41, publicId: "rapport41", kind, status: "queued" as const, formatVersion: null, ...counts, details }
        return success(
          new ImportReport({ ...attributes, importErrors: [], importedById, startedAt: null, finishedAt: null, createdAt: at }),
        )
      },
    }),
    queue: stub<ImportQueuePort>({
      async enqueue(input) {
        enqueued.push(input)
        return queueAccepts
      },
    }),
    schools: stub<SchoolRepositoryPort>({
      async countForCodeRegeneration(input) {
        counted.push(input)
        return schoolsCount
      },
    }),
    classrooms: stub<ClassroomRepositoryPort>({
      async countForLinkRegeneration(input) {
        counted.push(input)
        return 3120
      },
    }),
    policy: new RegenerateCodesInBulkPolicy(),
    clock: fixedClock(NOW),
  })
  const result = await useCase.call({ actor, dto: new CodeRegenerationInput({ target, selection, typedCount, currentYearOnly }) })
  return { result, created, finished, stale, enqueued, counted, details: created[0]?.details as Details | undefined }
}

test("RM-01 : une DRENA, aucun nombre à taper : rapport sans fichier avec la sélection et le nombre, puis la tâche", async () => {
  const { result, created, stale, enqueued, counted } = await start()
  expect(result).toMatchObject({ ok: true, value: { id: 41 } })
  expect(created).toEqual([
    {
      kind: "school_codes",
      checksumSha256: null,
      importedById: 7,
      at: NOW,
      details: { selection: { drena: "abidjan-1", school_year: null }, expected_count: 214 },
    },
  ])
  expect(enqueued).toEqual([{ kind: "school_codes", reportId: 41 }])
  expect(counted).toEqual([{ selection: SchoolSelection.from(ABIDJAN), createdBefore: NOW }])
  expect(stale).toEqual([{ kind: "school_codes", ...STALE }])
})

test("RM-15, RM-19 : les liens comptent par défaut les classes actives de l'année en cours", async () => {
  const { details, enqueued, counted } = await start({ target: "classroom_links" })
  expect(counted).toEqual([{ selection: SchoolSelection.from(ABIDJAN), schoolYear: "2026-2027", createdBefore: NOW }])
  expect(details).toEqual({ selection: { drena: "abidjan-1", school_year: "2026-2027" }, expected_count: 3120 })
  expect(enqueued).toEqual([{ kind: "classroom_links", reportId: 41 }])
})

test("RM-19 : sans « année en cours seulement », toutes les années sont comptées", async () => {
  const { details, counted } = await start({ target: "classroom_links", currentYearOnly: "0" })
  expect(counted).toMatchObject([{ schoolYear: null }])
  expect(details?.selection.school_year).toBeNull()
})

test("RM-16 : un établissement, depuis sa fiche, ne demande pas de nombre non plus", async () => {
  const { details } = await start({ target: "classroom_links", selection: { school: "lycee42" } })
  expect(details?.selection).toEqual({ school: "lycee42", school_year: "2026-2027" })
})

test.each<[string, Options, object]>([
  ["RM-06 : un nombre tapé faux", { selection: { status: "active" }, typedCount: "213" }, { typed_count: ["mismatch"] }],
  ["RM-06 : aucun nombre tapé", { selection: {} }, { typed_count: ["mismatch"] }],
  ["RM-07 : une sélection vide, avant le nombre tapé", { selection: {}, typedCount: "0", schoolsCount: 0 }, { base: ["empty"] }],
])("%s : invalide, aucun rapport n'est touché ni créé", async (_title, options, errors) => {
  const { result, created, stale, enqueued } = await start(options)
  expect(result).toMatchObject({ code: "invalid", errors })
  expect([created, stale, enqueued]).toEqual([[], [], []])
})

test("RM-06 : hors d'une DRENA, le bon nombre, espaces admis, lance", async () => {
  const { result, stale } = await start({ selection: {}, typedCount: " 214 " })
  expect(result.ok).toBe(true)
  expect(stale).toEqual([{ kind: "school_codes", ...STALE }])
})

test("RM-08 : une régénération du même genre en cours : conflict, rien en file ; l'autre genre passe", async () => {
  const { result, enqueued } = await start({ running: "school_codes" })
  expect(result).toEqual(failure("conflict", { kind: ["already_running"] }))
  expect(enqueued).toEqual([])
  expect((await start({ running: "school_codes", target: "classroom_links" })).result.ok).toBe(true)
})

test.each([
  ["l'équipe content", team("content", 3)],
  ["l'équipe field", team("field", 3)],
  ["une direction", direction({ userId: 3, schoolId: 1 })],
  ["un enseignant", teacher({ userId: 3, schoolId: 1 })],
  ["un visiteur", null],
])("RM-09, RM-22 : %s est refusé, avant tout comptage", async (_title, actor) => {
  for (const target of ["school_codes", "classroom_links"]) {
    const { result, counted, stale } = await start({ actor, target })
    expect(result).toMatchObject({ code: "forbidden" })
    expect([counted, stale]).toEqual([[], []])
  }
})

test("une tâche que la file refuse : rapport failed avec son motif, unavailable ; rien ne reste en file", async () => {
  const { result, finished, details } = await start({ queueAccepts: false })
  expect(result).toEqual(failure("unavailable"))
  expect(finished).toEqual([
    {
      id: 41,
      status: "failed",
      counts: { totalCount: 0, importedCount: 0, skippedCount: 0, errorCount: 0 },
      details,
      errors: [["$", "not_enqueued"]],
      at: NOW,
    },
  ])
})

test("une cible inconnue est invalide, rien n'est lu", async () => {
  const { result, counted } = await start({ target: "users" })
  expect(result).toEqual(failure("invalid", { target: ["inclusion"] }))
  expect(counted).toEqual([])
})
