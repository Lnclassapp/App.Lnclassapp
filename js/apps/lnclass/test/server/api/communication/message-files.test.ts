import { rm } from "node:fs/promises"
import { db } from "@lnclass/db"
import { ReadFilePolicy } from "@lnclass/domain/communication/policies/read-file-policy"
import { failure } from "@lnclass/domain/shared/result"
import { beforeAll, expect, vi } from "vitest"
import files from "#server/api/communication/message-files.routes.ts"
import { config } from "#server/config.ts"
import type { Router } from "#server/http/env.ts"
import { captureLogs } from "#server/http/log.ts"
import { expectForbiddenPage, expectNotFoundPage } from "../../../support/error-page.ts"
import { clientFor, testApp, type UserRow, visitor, withDatabase } from "../../../support/index.ts"
import * as s from "./support.ts"

withDatabase()
s.testStorage()
let app: Router
beforeAll(async () => {
  app = await testApp(files)
})

const PNG = s.fixture("photos/photo.png")
const withFiles = async (row: { id: number; public_id: string }) => {
  await s.attach(row.id, "image", PNG, "image/png")
  await s.attach(row.id, "audio", s.AUDIO, "audio/mpeg")
  return row
}
async function setting() {
  const school = await s.school({ name: "Collège Les Lauriers" })
  const b3 = await s.classroom(school)
  const kouassi = await s.teacher({ school, classrooms: [b3] })
  const create = async (columns: Parameters<typeof s.message>[1] = {}) =>
    withFiles(await s.message(kouassi, { audience: "classrooms", classrooms: [b3], ...columns }))
  return { school, b3, kouassi, create, awa: await s.student(b3.id), message: await create() }
}
type Row = { public_id: string }
const path = (kind: string, { public_id }: Row) => `/announcements/${public_id}/${kind}`
/** Les octets de la réponse, que le client de test lirait en texte. */
async function bytes(user: Pick<UserRow, "id" | "role">, address: string, headers: Record<string, string> = {}) {
  const { cookies } = await clientFor(user)
  const Cookie = [...cookies].map(([name, value]) => `${name}=${value}`).join("; ")
  const reply = await app.request(`http://localhost${address}`, { headers: { Cookie, ...headers } })
  return { status: reply.status, headers: reply.headers, data: Buffer.from(await reply.arrayBuffer()) }
}
const statuses = async (user: Pick<UserRow, "id" | "role">, message: Row) => {
  const client = await clientFor(user)
  return [(await client.get(path("image", message))).status, (await client.get(path("audio", message))).status]
}
const NOT_SERVED = [404, 404]
const SERVED = [200, 200]

s.check("AN-09 — l'élève de la classe reçoit l'image et l'audio, en ligne, jamais gardés ; aux deux adresses", async () => {
  const { awa, message } = await setting()
  const image = await bytes(awa, path("image", message))
  expect([image.status, image.headers.get("Content-Type"), image.data.equals(Buffer.from(PNG))]).toEqual([200, "image/png", true])
  expect(image.headers.get("Content-Disposition")).toMatch(/^inline; filename="image"/)
  expect(image.headers.get("Cache-Control")).toBe("private, no-store")
  expect(image.headers.get("Accept-Ranges")).toBe("bytes")
  const audio = await (await clientFor(awa)).get(`/api${path("audio", message)}`)
  expect([audio.status, audio.text, audio.headers.get("Content-Type"), audio.headers.get("Content-Range")]).toEqual([
    200,
    s.AUDIO,
    "audio/mpeg",
    null,
  ])
})

s.check("AV-12 — un enregistrement M4A, tel quel puis par plage", async () => {
  const { awa, create } = await setting()
  const m4a = Buffer.from(s.fixture("audio/marque-3gp4.m4a"))
  const message = await create()
  const { id } = await db().selectFrom("messages").select("id").where("public_id", "=", message.public_id).executeTakeFirstOrThrow()
  await s.attach(id, "audio", new Uint8Array(m4a), "audio/mp4")
  const whole = await bytes(awa, path("audio", message))
  expect([whole.status, whole.headers.get("Content-Type"), whole.data.equals(m4a)]).toEqual([200, "audio/mp4", true])
  const part = await bytes(awa, path("audio", message), { Range: "bytes=4-11" })
  expect([part.status, part.data.toString("latin1"), part.headers.get("Content-Range")]).toEqual([
    206,
    "ftyp3gp4",
    `bytes 4-11/${m4a.length}`,
  ])
})

s.check("AN-09 — 404 pour l'élève d'une autre classe, et avant, après, archivée ou retirée", async () => {
  const { school, awa, message, create } = await setting()
  expect(await statuses(await s.student((await s.classroom(school)).id), message)).toEqual(NOT_SERVED)
  const now = new Date()
  const states = [
    { status: "scheduled", published_at: s.shift(now, s.HOUR) },
    { published_at: s.shift(now, -31 * s.DAY), ends_at: s.shift(now, -1000) },
    { status: "archived" },
    { status: "withdrawn" },
  ]
  for (const state of states) expect(await statuses(awa, await create(state)), JSON.stringify(state)).toEqual(NOT_SERVED)
})

s.check("AN-19, B-032 — l'auteur garde ses fichiers archivés ; l'équipe, seulement ceux d'une annonce en ligne", async () => {
  const { kouassi, message, create } = await setting()
  const team = await s.teamMember()
  const archived = await create({ status: "archived" })
  expect(await statuses(kouassi, archived)).toEqual(SERVED)
  expect(await statuses(team, archived)).toEqual(NOT_SERVED)
  expect(await statuses(team, await create({ status: "draft" }))).toEqual(NOT_SERVED)
  expect(await statuses(team, message)).toEqual(SERVED)
})

s.check("AN-19 — la direction de l'établissement, tant que l'annonce est en ligne ; jamais une autre", async () => {
  const { school, message, create } = await setting()
  const direction = await s.schoolAdmin(school)
  expect(await statuses(direction, message)).toEqual(SERVED)
  expect(await statuses(await s.schoolAdmin(await s.school()), message)).toEqual(NOT_SERVED)
  for (const status of ["archived", "withdrawn"]) expect(await statuses(direction, await create({ status })), status).toEqual(NOT_SERVED)
})

s.check("sans ce fichier, annonce inconnue, autre fichier : 404", async () => {
  const { awa, b3, kouassi, message } = await setting()
  const client = await clientFor(awa)
  const without = await s.message(kouassi, { audience: "classrooms", classrooms: [b3] })
  const asked = [path("audio", without), path("image", { public_id: "inconnu" }), path("images", message), path("video", message)]
  for (const address of asked) expect((await client.get(`/api${address}`)).status, address).toBe(404)
  // Ouverte dans un navigateur : la page « Page introuvable ».
  for (const address of asked.slice(0, 2)) await expectNotFoundPage(client, address)
})

s.check("un refus : une page en 403 dans un navigateur, du JSON pour les balises <img> et <audio>", async () => {
  const { awa, message } = await setting()
  const refusal = vi.spyOn(ReadFilePolicy.prototype, "call").mockReturnValue(failure("forbidden"))
  const client = await clientFor(awa)
  for (const kind of ["image", "audio"]) await expectForbiddenPage(client, path(kind, message))
  refusal.mockRestore()
})

s.check("ADR-0078 §4.4 — une plage d'octets : 206 et Content-Range", async () => {
  const { awa, message } = await setting()
  const client = await clientFor(awa)
  const ranges = { "bytes=0-3": [0, 3], "bytes=250-": [250, 258], "bytes=-4": [255, 258] } as const
  for (const [Range, [first, last]] of Object.entries(ranges)) {
    const { status, text, headers } = await client.get(path("audio", message), { headers: { Range } })
    expect([status, text, headers.get("Content-Range"), headers.get("Accept-Ranges")], Range).toEqual([
      206,
      s.AUDIO.slice(first, last + 1),
      `bytes ${first}-${last}/${s.AUDIO.length}`,
      "bytes",
    ])
  }
})

s.check("une plage mal écrite ou hors du fichier : le fichier entier", async () => {
  const { awa, message } = await setting()
  const client = await clientFor(awa)
  for (const Range of ["bytes=-", "bytes=-0", "items=0-3", "bytes=0-3,5-6", "bytes=9000-", "bytes=5-2"]) {
    const { status, text, headers } = await client.get(path("audio", message), { headers: { Range } })
    expect([status, text, headers.get("Content-Range")], Range).toEqual([200, s.AUDIO, null])
  }
})

s.check("AN-09 — un visiteur part à la connexion", async () => {
  const { message } = await setting()
  const reply = await visitor().get(path("audio", message))
  expect([reply.status, reply.headers.get("Location")]).toEqual([302, "/login"])
})

s.check("un fichier disparu du stockage : 404, entier ou par plage, et le journal le dit", async () => {
  const { awa, message } = await setting()
  await rm(config().storage.root, { recursive: true, force: true })
  const lines: string[] = []
  captureLogs((line) => lines.push(line))
  expect((await bytes(awa, path("image", message))).status).toBe(404)
  expect((await bytes(awa, path("audio", message), { Range: "bytes=0-3" })).status).toBe(404)
  captureLogs(null)
  expect(lines.filter((line) => line.includes("message_file_missing") && line.includes(message.public_id))).toHaveLength(2)
})

s.check("une plage démesurée ne fait pas tomber la lecture", async () => {
  const { awa, message } = await setting()
  const huge = "9".repeat(40)
  for (const range of [`bytes=${huge}-`, `bytes=0-${huge}`, `bytes=-${huge}`])
    expect((await bytes(awa, path("audio", message), { Range: range })).status, range).toBeLessThan(500)
})
