import { beforeEach, expect, it } from "vitest"
import type { ImportQueuePort } from "../../../src/catalog/ports/import-queue-port.ts"
import type { ImportReportRepositoryPort } from "../../../src/catalog/ports/import-report-repository-port.ts"
import { StartClassroomGeneration } from "../../../src/classroom/use-cases/start-classroom-generation.ts"
import type { Actor } from "../../../src/identity/entities/actor.ts"
import { ManageSchoolPolicy } from "../../../src/school/policies/manage-school-policy.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { failure, success } from "../../../src/shared/result.ts"
import { actor, codeOf, FakeReports, refused, stub, unwrap } from "../fakes.ts"

const NOW = new Date("2026-09-28T12:00:00Z")
const TEAM = actor({ userId: 7, role: "team", teamRole: "content" })

let running: boolean
let queueAccepts: boolean
let calls: unknown[][]
beforeEach(() => {
  running = false
  queueAccepts = true
  calls = []
})
const start = (by: Actor | null = TEAM) =>
  new StartClassroomGeneration({
    reports: stub<ImportReportRepositoryPort>({
      async failStale({ kind, before, at }) {
        calls.push(["stale", kind, before, at])
        return 0
      },
      async create(input) {
        if (running) return failure("conflict", { kind: ["already_running"] })
        calls.push(["create", input])
        return success(new FakeReports(input.kind).report)
      },
      async finish({ id, status, errors }) {
        calls.push(["finish", id, status, errors.map(({ code }) => code)])
        return true
      },
    }),
    queue: stub<ImportQueuePort>({
      async enqueue({ kind, reportId }) {
        calls.push(["enqueue", kind, reportId])
        return queueAccepts
      },
    }),
    policy: new ManageSchoolPolicy(),
    clock: fixedClock(NOW),
  }).call({ actor: by })
const steps = () => calls.map(([step]) => step)

it("libère les rapports bloqués depuis 10 minutes, crée un rapport en attente sans fichier, puis lance la tâche", async () => {
  expect(unwrap(await start())).toMatchObject({ kind: "classrooms", status: "queued" })
  expect(calls).toEqual([
    ["stale", "classrooms", new Date("2026-09-28T11:50:00Z"), NOW],
    ["create", { kind: "classrooms", checksumSha256: null, importedById: 7, at: NOW }],
    ["enqueue", "classrooms", 1],
  ])
})

it("hors de l'équipe, le lancement est refusé et rien n'est créé", async () => {
  expect(codeOf(await start(actor({ userId: 3, role: "teacher", schoolId: 1 })))).toBe("forbidden")
  expect(codeOf(await start(null))).toBe("forbidden")
  expect(calls).toEqual([])
})

it("une génération déjà en cours donne conflict, sans seconde tâche", async () => {
  running = true
  expect(await start()).toEqual(refused("conflict", { kind: ["already_running"] }))
  expect(steps()).toEqual(["stale"])
})

it("une tâche que la file refuse : rapport failed avec son motif, unavailable", async () => {
  queueAccepts = false
  expect(await start()).toEqual(refused("unavailable"))
  expect(calls.at(-1)).toEqual(["finish", 1, "failed", ["not_enqueued"]])
})
