import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { db } from "@lnclass/db"
import { inRollback } from "@lnclass/db/testing"
import { ReadQuestionImage } from "@lnclass/domain/assessment/use-cases/read-question-image"
import { failure } from "@lnclass/domain/shared/result"
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest"
import exercises from "#server/api/assessment/exercises.routes.ts"
import routes from "#server/api/assessment/question-images.routes.ts"
import { config, configure } from "#server/config.ts"
import { captureLogs } from "#server/http/log.ts"
import { update } from "../../../assessment/queries/support.ts"
import { photo, questionImage } from "../../../assessment/repositories/support.ts"
import { expectForbiddenPage, expectNotFoundPage } from "../../../support/error-page.ts"
import { clientFor, signInAs, testApp, visitor, withDatabase } from "../../../support/index.ts"
import { opened, pupilElsewhere } from "./copies-support.ts"

let root: string
beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), "question-images-api-"))
  configure({ ...config(), storage: { service: "test", root, bucket: null } })
  await testApp([routes, exercises])
})
afterAll(async () => {
  configure(null)
  await rm(root, { recursive: true, force: true })
})
afterEach(() => {
  captureLogs(null)
  vi.restoreAllMocks()
})
withDatabase()

const NEVER_KEPT = "private, no-store"
const path = ({ public_id }: { public_id: string }) => `/api/images/questions/${public_id}`
const setup = async () => {
  const set = await opened()
  const shown = await questionImage({ question_id: set.exercise.questions[0]?.id ?? 0, alt: "Une pile" }, "photo.png")
  return { ...set, shown }
}

it(
  "l'élève du niveau reçoit l'image publiée, gardée une heure ; à l'adresse de Rails aussi ; 304 sur son ETag",
  inRollback(async () => {
    const { client, shown } = await setup()
    for (const address of [path(shown), `/images/questions/${shown.public_id}`]) {
      const { status, headers, text } = await client.get(address)
      expect(status).toBe(200)
      expect(headers.get("Content-Type")).toBe("image/png")
      expect(headers.get("Cache-Control")).toBe("max-age=3600, private")
      expect(text).toBe(new TextDecoder().decode(await photo("photo.png")))
      const etag = headers.get("ETag") ?? ""
      for (const known of [etag, `W/${etag}`, `"autre", ${etag}`]) {
        const again = await client.get(address, { headers: { "If-None-Match": known } })
        expect([again.status, again.text, again.headers.get("ETag")]).toEqual([304, "", etag])
      }
      expect((await client.get(address, { headers: { "If-None-Match": '"autre"' } })).status).toBe(200)
    }
  }),
)

it(
  "brouillon : 404 pour l'élève ; l'équipe la lit, jamais gardée",
  inRollback(async () => {
    const { client, exercise, shown } = await setup()
    await update("exercises", exercise.id, { status: "draft", published_at: null })
    expect((await client.get(path(shown))).status).toBe(404)
    const { status, headers } = await (await signInAs("team")).get(path(shown))
    expect([status, headers.get("Cache-Control")]).toEqual([200, NEVER_KEPT])
  }),
)

it(
  "autre niveau, non rattachée, inconnue : 404 ; visiteur : 401",
  inRollback(async () => {
    const { client, shown } = await setup()
    const orphan = await questionImage()
    const known = { "If-None-Match": `"${shown.public_id}"` }
    expect((await (await clientFor(await pupilElsewhere())).get(path(shown), { headers: known })).status).toBe(404)
    expect((await client.get(path(orphan))).status).toBe(404)
    expect((await client.get(path({ public_id: "inconnue" }))).status).toBe(404)
    await expectNotFoundPage(client, "/images/questions/inconnue")
    expect((await visitor().get(path(shown))).status).toBe(401)
  }),
)

it(
  "un refus : une page en 403 dans un navigateur, du JSON pour la balise <img>",
  inRollback(async () => {
    const { client, shown } = await setup()
    vi.spyOn(ReadQuestionImage.prototype, "call").mockResolvedValue(failure("forbidden"))
    await expectForbiddenPage(client, `/images/questions/${shown.public_id}`)
  }),
)

it(
  "l'enseignant reçoit la même réponse que pour l'exercice ; archivé, 404 pour lui et pour l'élève",
  inRollback(async () => {
    const { client, exercise, shown } = await setup()
    const teacher = await signInAs("teacher")
    const statuses = async () =>
      Promise.all([`/api/exercises/${exercise.public_id}`, path(shown)].map(async (address) => (await teacher.get(address)).status))
    expect(await statuses()).toEqual([200, 200])
    await update("exercises", exercise.id, { status: "archived", archived_at: new Date() })
    expect(await statuses()).toEqual([404, 404])
    expect((await client.get(path(shown))).status).toBe(404)
  }),
)

it(
  "sans son fichier : 404 jamais gardé, et le journal le dit",
  inRollback(async () => {
    const { client, shown } = await setup()
    const lines: string[] = []
    captureLogs((line) => lines.push(line))
    const missing = async () => {
      const { status, headers } = await client.get(path(shown))
      expect([status, headers.get("Cache-Control"), headers.get("ETag")]).toEqual([404, NEVER_KEPT, null])
      expect(lines.splice(0).join("")).toContain(shown.public_id)
    }
    await rm(root, { recursive: true, force: true })
    await missing()
    await db()
      .deleteFrom("active_storage_attachments")
      .where("record_type", "=", "Orm::QuestionImage")
      .where("record_id", "=", shown.id)
      .execute()
    await missing()
  }),
)

it(
  "envoyer une image de question : l'adresse n'existe plus",
  inRollback(async () => {
    expect((await (await signInAs("team")).post("/api/teams/question-images")).status).toBe(404)
  }),
)
