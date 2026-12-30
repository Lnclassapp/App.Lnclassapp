import { beforeEach, expect, it } from "vitest"
import type { ClassroomRepositoryPort } from "../../../src/classroom/ports/classroom-repository-port.ts"
import { RegenerateClassroomLinks } from "../../../src/classroom/use-cases/regenerate-classroom-links.ts"
import type { UserRepositoryPort } from "../../../src/identity/ports/user-repository-port.ts"
import { RegenerationCandidate } from "../../../src/school/entities/regeneration-candidate.ts"
import { RegenerateCodesInBulkPolicy } from "../../../src/school/policies/regenerate-codes-in-bulk-policy.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { actor, FakeAuditLog, FakeReports, FakeTransaction, Refused, stub, unwrap } from "../fakes.ts"

const LAUNCH = new Date("2026-10-16T12:00:00Z")
const NOW = new Date("2026-10-16T12:01:00Z")
const ADMIN = actor({ userId: 7, role: "team", teamRole: "admin" })
const candidate = (id: number, label: string, rotatedAt: Date | null = null) =>
  new RegenerationCandidate({ id, publicId: `p${id}`, label, schoolId: 4, rotatedAt })
const CLASSROOMS = [candidate(10, "Lycée · 6e 1"), candidate(11, "Lycée · 6e 2")]

let reports: FakeReports
let auditLog: FakeAuditLog
let batches: unknown[]
let writes: { ids: readonly number[]; at: Date; unchangedSince: Date }[]
beforeEach(() => {
  const details = { selection: { school: "lycee42", school_year: "2026-2027" }, expected_count: 2 }
  reports = new FakeReports("classroom_links", { details, createdAt: LAUNCH })
  auditLog = new FakeAuditLog()
  batches = []
  writes = []
})

const regenerate = (candidates: readonly RegenerationCandidate[], refusedId: number | null = null) =>
  new RegenerateClassroomLinks({
    classrooms: stub<ClassroomRepositoryPort>({
      async linkRegenerationBatch({ selection, schoolYear, createdBefore, afterId, limit }) {
        batches.push([selection.toH(), schoolYear, createdBefore])
        return candidates.filter(({ id }) => id > afterId).slice(0, limit)
      },
      async rotateLinkTokens(input) {
        if (input.ids.length > 1 && input.ids.some((id) => id === refusedId)) throw new Refused()
        writes.push(input)
        return input.ids
      },
    }),
    reports: reports.port,
    users: stub<UserRepositoryPort>({ actorFor: async ({ userId }) => (userId === 7 ? ADMIN : null) }),
    auditLog,
    transaction: new FakeTransaction(),
    policy: new RegenerateCodesInBulkPolicy(),
    clock: fixedClock(NOW),
    logger: { warn: () => {} },
  }).call({ reportId: 1 })
const rotated = () => writes.flatMap(({ ids }) => ids)

it("RM-17, RM-19 : les classes de la sélection et de l'année du rapport changent de lien", async () => {
  unwrap(await regenerate(CLASSROOMS))
  expect(writes).toEqual([{ ids: [10, 11], at: NOW, unchangedSince: LAUNCH }])
  expect(batches[0]).toEqual([{ school: "lycee42" }, "2026-2027", LAUNCH])
  expect(reports.finished?.counts).toEqual({ totalCount: 2, importedCount: 2, skippedCount: 0, errorCount: 0 })
})

it("RM-23 : une ligne d'audit par classe, sur son établissement, avec le rapport et jamais un jeton", async () => {
  await regenerate(CLASSROOMS)
  const line = (id: string) => ({
    action: "school.changed",
    actorId: 7,
    at: NOW,
    subjectType: "School",
    subjectId: 4,
    metadata: { change: "classroom_link_changed", classroom_public_id: id, report_public_id: "rapport1" },
  })
  expect(auditLog.many).toEqual([line("p10"), line("p11")])
})

it("RM-20 : un lien changé à la main depuis le lancement n'est pas changé de nouveau", async () => {
  const byHand = candidate(10, "Lycée · 6e 1", new Date("2026-10-16T12:00:01Z"))
  await regenerate([byHand, ...CLASSROOMS.slice(1)])
  expect(rotated()).toEqual([11])
  expect(reports.finished?.counts.skippedCount).toBe(1)
})

it("RM-24 : un lot refusé par l'index unique des jetons est rejoué classe par classe", async () => {
  await regenerate(CLASSROOMS, 11)
  expect(rotated()).toEqual([10, 11])
  expect(reports.finished?.counts.importedCount).toBe(2)
})
