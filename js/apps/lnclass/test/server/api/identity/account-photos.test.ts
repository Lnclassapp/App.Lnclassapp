import { mkdtemp, readFile, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { db } from "@lnclass/db"
import { create } from "@lnclass/db/testing"
import { afterAll, afterEach, beforeAll, expect, it } from "vitest"
import { accountPhotoUrl } from "#server/api/identity/account-photo-url.ts"
import accountPhotos from "#server/api/identity/account-photos.routes.ts"
import { config, configure } from "#server/config.ts"
import { captureLogs } from "#server/http/log.ts"
import { ProfilePhotoStore } from "#server/infrastructure/identity/repositories/profile-photo-store.ts"
import { expectForbiddenPage, expectNotFoundPage } from "../../../support/error-page.ts"
import { type Client, clientFor, signInAs, testApp, type UserRow, visitor, withDatabase } from "../../../support/index.ts"

const PHOTO = join(import.meta.dirname, "../../../../../../../test/fixtures/files/photos/photo.jpg")
withDatabase()

let root: string
let photo: Buffer
let student: UserRow
let classroom: { id: number }
// Sans transaction de test : le fichier de la photo part après la validation.
beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), "account-photos-"))
  configure({ ...config(), storage: { service: "test", root, bucket: null } })
  testApp(accountPhotos)
  photo = await readFile(PHOTO)
  classroom = await create("classrooms")
  student = await create("users", { role: "student" })
  await create("classroom_students", { classroom_id: classroom.id, student_id: student.id, primary: true })
  await new ProfilePhotoStore().attach({ userId: student.id, data: new Uint8Array(photo), contentType: "image/jpeg" })
})
afterAll(async () => {
  configure(null)
  await rm(root, { recursive: true, force: true })
})

afterEach(() => captureLogs(null))

const teacherOf = async (classroomId: number) => {
  const { school_id: schoolId } = await db()
    .selectFrom("classrooms")
    .select("school_id")
    .where("id", "=", classroomId)
    .executeTakeFirstOrThrow()
  const teacher = await signInAs("teacher", {}, { schoolId })
  await create("teacher_classrooms", { teacher_id: teacher.user.id, classroom_id: classroomId })
  return teacher
}
const photoOf = (client: Client, publicId = student.public_id) => client.get(`/accounts/${publicId}/photo?v=any`)

it("un visiteur est renvoyé à la connexion", async () => {
  const reply = await photoOf(visitor())
  expect([reply.status, reply.headers.get("Location")]).toEqual([302, "/login"])
})

it("l'élève, l'enseignant de sa classe et l'équipe reçoivent la photo, privée, en ligne, à l'adresse de Rails et à celle de l'API", async () => {
  const readers = { élève: await clientFor(student), enseignant: await teacherOf(classroom.id), équipe: await signInAs("team") }
  for (const [who, reader] of Object.entries(readers))
    for (const prefix of ["", "/api"]) {
      const { status, text, headers } = await reader.get(`${prefix}/accounts/${student.public_id}/photo?v=any`)
      expect(status, who).toBe(200)
      expect(text).toBe(new TextDecoder().decode(photo))
      expect(headers.get("Content-Type")).toBe("image/jpeg")
      expect(headers.get("Cache-Control")).toBe("max-age=86400, private")
      expect(headers.get("Content-Disposition")).toMatch(/^inline; filename="photo"/)
      expect(headers.get("X-Content-Type-Options")).toBe("nosniff")
    }
})

it("un autre élève de la classe et l'enseignant d'une autre classe sont refusés", async () => {
  const classmate = await signInAs("student")
  await create("classroom_students", { classroom_id: classroom.id, student_id: classmate.user.id, primary: true })
  for (const reader of [classmate, await teacherOf((await create("classrooms")).id)]) {
    const { status, json } = await photoOf(reader)
    expect([status, json]).toEqual([403, { error: "forbidden" }])
  }
})

it("un compte sans photo, ou inconnu : 404", async () => {
  const team = await signInAs("team")
  expect((await photoOf(team, (await create("users")).public_id)).status).toBe(404)
  expect((await photoOf(team, "inconnu")).status).toBe(404)
})

it("ouverte dans un navigateur, une photo absente montre « Page introuvable » ; une photo refusée, une page en 403", async () => {
  const team = await signInAs("team")
  for (const publicId of [(await create("users")).public_id, "inconnu"]) await expectNotFoundPage(team, `/accounts/${publicId}/photo`)
  const stranger = await signInAs("student")
  await expectForbiddenPage(stranger, `/accounts/${student.public_id}/photo`)
})

it("une photo dont le fichier a disparu du stockage : 404 comme une photo absente, et le journal le dit", async () => {
  const lost = await create("users", { role: "student" })
  await new ProfilePhotoStore().attach({ userId: lost.id, data: new Uint8Array(photo), contentType: "image/jpeg" })
  const { key } = await db()
    .selectFrom("active_storage_blobs as blob")
    .innerJoin("active_storage_attachments as attached", "attached.blob_id", "blob.id")
    .select("blob.key")
    .where("attached.record_type", "=", "Orm::User")
    .where("attached.record_id", "=", lost.id)
    .executeTakeFirstOrThrow()
  await rm(join(root, key.slice(0, 2), key.slice(2, 4), key))
  const lines: string[] = []
  captureLogs((line) => lines.push(line))
  const team = await signInAs("team")
  expect((await photoOf(team, lost.public_id)).status).toBe(404)
  expect(lines.join("")).toContain("account_photo_missing")
})

it("l'adresse porte la version du fichier ; aucune adresse sans photo", () => {
  expect(accountPhotoUrl("abc123", "XyZ-_")).toBe("/accounts/abc123/photo?v=XyZ-_")
  expect(accountPhotoUrl("abc123", null)).toBeNull()
})
