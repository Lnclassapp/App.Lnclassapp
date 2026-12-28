import { ImportKind } from "@lnclass/domain/catalog/entities/import-kind"
import { afterEach, expect, test } from "vitest"
import { IMPORT_JOBS, ImportQueue } from "#server/infrastructure/catalog/repositories/import-queue.ts"
import { setQueue } from "#server/jobs/runner.ts"

const queue = new ImportQueue()
const queued: unknown[] = []
const answering = (isAccepted: boolean) =>
  setQueue({
    enqueue: async (name, payload) => {
      if (isAccepted) queued.push([name, payload])
      return isAccepted
    },
  })
afterEach(() => {
  setQueue(null)
  queued.length = 0
})

test("chaque type de rapport (imports et génération des classes) nomme sa tâche", () => {
  expect(Object.keys(IMPORT_JOBS).toSorted()).toEqual([...ImportKind.REPORT_KINDS].toSorted())
  expect(IMPORT_JOBS.schools).toBe("school/import_schools")
})

test("met la tâche du type en file avec l'id du rapport", async () => {
  answering(true)

  expect(await queue.enqueue({ kind: "schools", reportId: 42 })).toBe(true)
  expect(queued).toEqual([["school/import_schools", { reportId: 42 }]])
})

test("une mise en file refusée est rendue false, jamais true", async () => {
  answering(false)

  expect(await queue.enqueue({ kind: "schools", reportId: 42 })).toBe(false)
})

test("un type sans tâche lève à la mise en file", async () => {
  await expect(queue.enqueue({ kind: "inconnu", reportId: 1 })).rejects.toThrow(RangeError)
})
