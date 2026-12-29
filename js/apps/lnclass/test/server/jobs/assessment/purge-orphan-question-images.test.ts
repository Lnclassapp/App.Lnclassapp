import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { db } from "@lnclass/db"
import { afterAll, beforeAll, expect, it } from "vitest"
import { config, configure } from "#server/config.ts"
import { captureLogs } from "#server/http/log.ts"
import purge from "#server/jobs/assessment/purge-orphan-question-images.job.ts"
import { minutesBefore, questionImage } from "../../../assessment/repositories/support.ts"
import { withDatabase } from "../../../support/index.ts"

let root: string
beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), "purge-images-"))
  configure({ ...config(), storage: { service: "test", root, bucket: null } })
})
afterAll(async () => {
  captureLogs(null)
  configure(null)
  await rm(root, { recursive: true, force: true })
})
withDatabase()

const ids = async (table: "question_images" | "active_storage_blobs") =>
  (await db().selectFrom(table).select("id").orderBy("id").execute()).map(({ id }) => id)

it("supprime l'orpheline de 49 h avec son fichier, garde celle de 47 h, et journalise le nombre, zéro compris", async () => {
  await questionImage({ created_at: minutesBefore(new Date(), 49 * 60) })
  const [stale] = await ids("active_storage_blobs")
  const recent = await questionImage({ created_at: minutesBefore(new Date(), 47 * 60) })
  const lines: string[] = []
  captureLogs((line) => lines.push(line))

  expect(purge.cron).toBe("50 3 * * *")
  expect(await purge.perform({} as never)).toBe(1)
  expect(await ids("question_images")).toEqual([recent.id])
  const blobs = await ids("active_storage_blobs")
  expect(blobs).toHaveLength(1)
  expect(blobs).not.toContain(stale)
  expect(await purge.perform({} as never)).toBe(0)
  const told = lines.filter((line) => line.includes("orphan_question_images_purged"))
  expect(told.map((line) => (line.includes('"rows":1') ? 1 : line.includes('"rows":0') ? 0 : line))).toEqual([1, 0])
})
