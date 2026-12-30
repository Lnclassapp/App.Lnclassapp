import { afterEach, expect, test, vi } from "vitest"
import type { Actor } from "../../../src/identity/entities/actor.ts"
import type { UserRepositoryPort } from "../../../src/identity/ports/user-repository-port.ts"
import { RegenerationCandidate } from "../../../src/school/entities/regeneration-candidate.ts"
import { SchoolCode } from "../../../src/school/entities/school-code.ts"
import { RegenerateCodesInBulkPolicy } from "../../../src/school/policies/regenerate-codes-in-bulk-policy.ts"
import type { SchoolRepositoryPort } from "../../../src/school/ports/school-repository-port.ts"
import { RegenerateSchoolCodes } from "../../../src/school/use-cases/regenerate-school-codes.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { failure } from "../../../src/shared/result.ts"
import { daysBefore, FakeAuditLog, FakeReports, FakeTransaction, OtherRefusal, Refused, secondsAfter, stub, team } from "../fakes.ts"

const LAUNCH = new Date("2026-10-16T12:00:00Z")
const NOW = secondsAfter(LAUNCH, 60)
const DETAILS = { selection: { drena: "abidjan-1" }, expected_count: 3 }
const candidate = (id: number, label: string, rotatedAt: Date | null = null): RegenerationCandidate =>
  new RegenerationCandidate({ id, publicId: `p${id}`, label, schoolId: id, rotatedAt })
const schools = (count: number) => Array.from({ length: count }, (_, index) => candidate(index + 1, `Lycée ${index + 1}`))
const reportOf = (options: ConstructorParameters<typeof FakeReports>[1] = {}) =>
  new FakeReports("school_codes", { details: DETAILS, createdAt: LAUNCH, ...options })
const counts = (totalCount: number, importedCount: number, skippedCount: number, errorCount: number) => ({
  totalCount,
  importedCount,
  skippedCount,
  errorCount,
})
const STOPPED = failure("conflict", { base: ["no_longer_running"] })

type Options = {
  reports?: FakeReports
  actor?: Actor | null
  batchSize?: number
  /** id → combien d'écritures le refusent comme code déjà pris. */
  collisions?: Record<number, number>
  changedMeanwhile?: number[]
  otherRefusals?: number[]
  unreachable?: boolean
}

/** Comme la base : l'UPDATE n'écrit que les lignes inchangées depuis le lancement ; un code pris lève avant toute écriture. */
function setup(candidates: RegenerationCandidate[], options: Options = {}) {
  const { reports = reportOf(), actor = team(), batchSize = 200, changedMeanwhile = [], otherRefusals = [], unreachable = false } = options
  const collisions = new Map(Object.entries(options.collisions ?? {}).map(([id, times]) => [Number(id), times]))
  const codes = new Map<number, string>()
  const batches: Parameters<SchoolRepositoryPort["codeRegenerationBatch"]>[0][] = []
  const writes: { at: Date; unchangedSince: Date }[] = []
  const warnings: string[] = []
  const auditLog = new FakeAuditLog()
  let takenReads = 0
  const useCase = new RegenerateSchoolCodes({
    schools: stub<SchoolRepositoryPort>({
      async takenSchoolCodes() {
        takenReads += 1
        return new Set(["aaaaaa"])
      },
      async codeRegenerationBatch(input) {
        if (unreachable) throw new Error("base indisponible")
        batches.push(input)
        return candidates.filter(({ id }) => id > input.afterId).slice(0, input.limit)
      },
      async replaceSchoolCodes({ rows, at, unchangedSince }) {
        writes.push({ at, unchangedSince })
        if (rows.some(({ id }) => otherRefusals.includes(id))) throw new OtherRefusal()
        const taken = rows.find(({ id }) => (collisions.get(id) ?? 0) > 0)
        if (taken) {
          collisions.set(taken.id, (collisions.get(taken.id) ?? 0) - 1)
          throw new Refused()
        }
        const written = rows.filter(({ id }) => !changedMeanwhile.includes(id))
        for (const { id, schoolCode } of written) codes.set(id, schoolCode)
        return written.map(({ id }) => id)
      },
    }),
    reports: reports.port,
    users: stub<UserRepositoryPort>({ actorFor: async ({ userId }) => (userId === 7 ? actor : null) }),
    auditLog,
    transaction: new FakeTransaction(),
    policy: new RegenerateCodesInBulkPolicy(),
    clock: fixedClock(NOW),
    logger: { warn: (message) => void warnings.push(message) },
    batchSize,
  })
  const run = () => useCase.call({ reportId: 1 })
  return { run, reports, codes, batches, writes, warnings, auditLog, takenReads: () => takenReads }
}

afterEach(() => vi.restoreAllMocks())

test("RM-02 : chaque école reçoit un code neuf, valide et distinct, lot par lot, et le rapport les compte", async () => {
  const { run, reports, codes, batches, writes } = setup(schools(5), { batchSize: 2 })
  expect((await run()).ok).toBe(true)
  expect([...codes.keys()]).toEqual([1, 2, 3, 4, 5])
  expect([...codes.values()].every(SchoolCode.isValid)).toBe(true)
  expect(new Set([...codes.values(), "aaaaaa"]).size).toBe(6)
  expect(writes).toEqual(Array.from({ length: 3 }, () => ({ at: NOW, unchangedSince: LAUNCH })))
  expect(reports.advances).toEqual([0, 2, 4, 5])
  expect(batches.map(({ afterId }) => afterId)).toEqual([0, 2, 4, 5])
  expect(batches[0]).toMatchObject({ createdBefore: LAUNCH, limit: 2 })
  expect(batches[0]?.selection.toH()).toEqual({ drena: "abidjan-1" })
  expect(reports.finished).toEqual({ status: "completed", counts: counts(5, 5, 0, 0), details: DETAILS, errors: [] })
})

test("RM-02 : les codes pris sont lus une fois et donnés à chaque tirage, qui les complète", async () => {
  const draws: [number, number][] = []
  const original = SchoolCode.generateUnique
  vi.spyOn(SchoolCode, "generateUnique").mockImplementation((input) => {
    draws.push([input.count, input.taken.size])
    return original(input)
  })
  const { run, takenReads } = setup(schools(3), { batchSize: 2 })
  await run()
  expect(takenReads()).toBe(1)
  expect(draws).toEqual([
    [2, 1],
    [1, 3],
  ])
})

test("RM-05, RM-12 : une ligne de journal par école, avec le rapport et jamais le code ; puis un import.run", async () => {
  const { run, codes, auditLog } = setup(schools(2))
  await run()
  expect(auditLog.many).toHaveLength(2)
  expect(auditLog.many[0]).toEqual({
    action: "school.changed",
    actorId: 7,
    at: NOW,
    subjectType: "School",
    subjectId: 1,
    metadata: { change: "code_regenerated", public_id: "p1", report_public_id: "rapport1" },
  })
  for (const code of codes.values()) expect(JSON.stringify(auditLog.many)).not.toContain(code)
  expect(auditLog.events).toEqual([
    {
      action: "import.run",
      actorId: 7,
      at: NOW,
      subjectType: "ImportReport",
      subjectId: 1,
      metadata: { kind: "school_codes", status: "completed", total_count: 2, imported_count: 2, skipped_count: 0, error_count: 0 },
    },
  ])
})

test("RM-10 : une école changée depuis le lancement est comptée « déjà changé » sans être écrite ; un changement plus ancien l'est", async () => {
  const { run, reports, codes } = setup([candidate(1, "A", LAUNCH), candidate(2, "B", daysBefore(LAUNCH, 1)), candidate(3, "C")])
  await run()
  expect([...codes.keys()]).toEqual([2, 3])
  expect(reports.finished?.counts).toEqual(counts(3, 2, 1, 0))
})

test("RM-21 : un lot dont toutes les écoles ont changé n'écrit rien, pas même une requête vide", async () => {
  const { run, reports, writes, auditLog } = setup([candidate(1, "A", LAUNCH), candidate(2, "B", secondsAfter(LAUNCH, 1))])
  await run()
  expect([writes, auditLog.many]).toEqual([[], []])
  expect(reports.finished?.counts).toEqual(counts(2, 0, 2, 0))
})

test("RM-10 : une école changée entre la lecture et l'écriture est laissée par la garde de l'UPDATE, comptée déjà changée", async () => {
  const { run, reports, codes, auditLog } = setup(schools(3), { changedMeanwhile: [2] })
  await run()
  expect([...codes.keys()]).toEqual([1, 3])
  expect(auditLog.many.map(({ subjectId }) => subjectId)).toEqual([1, 3])
  expect(reports.finished?.counts).toEqual(counts(3, 2, 1, 0))
})

test("RM-11, RM-24 : un lot refusé sur un code pris est rejoué école par école ; cinq refus la mettent en erreur, par son nom", async () => {
  const { run, reports, codes, writes, auditLog } = setup(schools(3), { collisions: { 2: 1, 3: 5 } })
  await run()
  expect([...codes.keys()]).toEqual([1, 2])
  expect(reports.finished).toMatchObject({ counts: counts(3, 2, 0, 1), errors: [{ path: "Lycée 3", code: "write_failed" }] })
  // Le lot, puis une, une et cinq tentatives.
  expect(writes).toHaveLength(1 + 1 + 1 + 5)
  expect(auditLog.many.map(({ subjectId }) => subjectId)).toEqual([1, 2])
})

test("un refus qui n'est pas une collision : une seule tentative, en erreur avec sa classe, noté au journal sans aucun code", async () => {
  const { run, reports, codes, writes, warnings } = setup(schools(3), { otherRefusals: [2] })
  await run()
  expect([...codes.keys()]).toEqual([1, 3])
  expect(writes).toHaveLength(1 + 1 + 1 + 1)
  expect(reports.finished).toMatchObject({
    counts: counts(3, 2, 0, 1),
    errors: [{ path: "Lycée 2", code: "write_failed", params: { exception: "OtherRefusal" } }],
  })
  expect(warnings).toEqual([expect.stringMatching(/rapport1.*Lycée 2.*OtherRefusal/)])
  for (const code of codes.values()) expect(warnings[0]).not.toContain(code)
})

test.each([
  ["le droit retiré avant le départ", team("field")],
  ["un auteur anonymisé, qui n'a plus d'acteur", null],
])("%s : rapport failed avec son motif, rien n'est écrit", async (_title, actor) => {
  const { run, reports, codes, batches } = setup(schools(2), { actor })
  expect(await run()).toMatchObject({ code: "forbidden" })
  expect(reports.finished).toMatchObject({ status: "failed", errors: [{ path: "$", code: "forbidden" }] })
  expect(codes.size).toBe(0)
  expect(batches).toEqual([])
})

test("un rapport déjà passé failed quand la tâche démarre ne tourne pas du tout", async () => {
  const { run, reports, batches } = setup(schools(2), { reports: reportOf({ advanceRefusedAfter: 0 }) })
  expect(await run()).toEqual(STOPPED)
  expect(batches).toEqual([])
  expect(reports.finished).toBeNull()
})

test("un rapport passé failed en chemin arrête la tâche au premier lot qu'il ne peut avancer", async () => {
  const { run, reports, codes, auditLog } = setup(schools(5), { reports: reportOf({ advanceRefusedAfter: 2 }), batchSize: 2 })
  expect(await run()).toEqual(STOPPED)
  expect([...codes.keys()]).toEqual([1, 2, 3, 4])
  expect(reports.finished).toBeNull()
  expect(auditLog.events).toEqual([])
})

test("un rapport passé failed juste avant la fin n'est ni clos ni journalisé comme terminé", async () => {
  const { run, auditLog } = setup(schools(2), { reports: reportOf({ finishRefused: true }) })
  expect(await run()).toEqual(STOPPED)
  expect(auditLog.events).toEqual([])
})

test("RM-21 : un rapport terminé relancé ne change rien", async () => {
  const { run, reports, codes, batches } = setup(schools(2), { reports: reportOf({ status: "completed" }) })
  expect(await run()).toEqual(failure("conflict", { base: ["already_claimed"] }))
  expect(codes.size).toBe(0)
  expect(batches).toEqual([])
  expect(reports.finished).toBeNull()
})

test("RM-21 : un rapport laissé importing par une tâche morte est repris ; ce qu'elle a changé est compté déjà changé", async () => {
  const candidates = [candidate(1, "A", secondsAfter(LAUNCH, 10)), candidate(2, "B")]
  const { run, reports, codes } = setup(candidates, { reports: reportOf({ status: "importing" }) })
  expect((await run()).ok).toBe(true)
  expect([...codes.keys()]).toEqual([2])
  expect(reports.finished?.counts).toEqual(counts(2, 1, 1, 0))
})

test("une panne imprévue passe le rapport failed, puis remonte à la tâche", async () => {
  const { run, reports } = setup([], { unreachable: true })
  await expect(run()).rejects.toThrow("base indisponible")
  expect(reports.finished?.status).toBe("failed")
})

test("une sélection vide se termine, rien n'est compté", async () => {
  const { run, reports } = setup([])
  expect((await run()).ok).toBe(true)
  expect(reports.finished).toMatchObject({ status: "completed", counts: counts(0, 0, 0, 0) })
})
