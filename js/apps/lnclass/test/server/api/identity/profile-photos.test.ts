import { mkdtemp, readdir, readFile, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { db } from "@lnclass/db"
import { afterAll, beforeAll, expect, it } from "vitest"
import { accountPhotoUrl } from "#server/api/identity/account-photo-url.ts"
import profilePhotos from "#server/api/identity/profile-photos.routes.ts"
import { config, configure } from "#server/config.ts"
import { PhotoVersions } from "#server/infrastructure/identity/queries/photo-versions.ts"
import { ProfilePhotoStore } from "#server/infrastructure/identity/repositories/profile-photo-store.ts"
import { type SignedInClient, signInAs, testApp, upload, visitor, withDatabase } from "../../../support/index.ts"

const PHOTOS = join(import.meta.dirname, "../../../../../../../test/fixtures/files/photos")
withDatabase()

let root: string
// Sans transaction de test : le fichier de la photo part après la validation.
beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), "profile-photos-"))
  configure({ ...config(), storage: { service: "test", root, bucket: null } })
  testApp(profilePhotos)
})
afterAll(async () => {
  configure(null)
  await rm(root, { recursive: true, force: true })
})

const fixture = (name: string) => readFile(join(PHOTOS, name))
const change = (client: { patch: SignedInClient["patch"] }, bytes: Uint8Array, type = "image/jpeg", fields = {}) =>
  client.patch("/api/profile/photo", upload(fields, { photo: { bytes, name: "photo", type } }))
const stored = ({ user }: SignedInClient) => new ProfilePhotoStore().read({ userId: user.id })
const audits = ({ user }: SignedInClient, action: string) =>
  db().selectFrom("audit_events").selectAll().where("action", "=", action).where("actor_id", "=", user.id).execute()
const files = async () => (await readdir(root, { recursive: true, withFileTypes: true })).filter((entry) => entry.isFile()).length
const flash = (message: string, kind = "notice") => ({ flash: { kind, message } })

it("un visiteur est renvoyé à la connexion, rien n'est écrit", async () => {
  const guest = visitor()
  const replies = [
    await guest.get("/api/profile/photo/edit"),
    await change(guest, await fixture("photo.jpg")),
    await guest.delete("/api/profile/photo"),
  ]
  for (const { status, json } of replies) expect([status, json]).toEqual([401, { redirect: "/login" }])
  expect(await files()).toBe(0)
})

it("la photo est stockée sans Exif et tracée, montrée par la fenêtre, puis retirée avec son fichier", async () => {
  const student = await signInAs("student", { first_name: "Aya", last_name: "Koné" })
  const edit = async () => (await student.get("/api/profile/photo/edit")).json
  expect(await edit()).toEqual({ displayName: "Aya Koné", photoUrl: null })

  const { status, json } = await change(student, await fixture("photo_exif.jpg"))

  expect([status, json]).toEqual([200, flash("Ta photo est enregistrée.")])
  const photo = await stored(student)
  expect(photo?.contentType).toBe("image/jpeg")
  const bytes = Buffer.from(photo?.data ?? [])
  expect(bytes.length).toBeGreaterThan(0)
  expect(bytes.includes("Exif")).toBe(false)
  expect(await audits(student, "profile.photo_changed")).toMatchObject([
    {
      subject_type: "User",
      subject_id: student.user.id,
      metadata: { content_type: "image/jpeg", byte_size: bytes.length, width: 64, height: 48, replaced: false },
    },
  ])
  const version = (await PhotoVersions.for({ userIds: [student.user.id] })).get(student.user.id) ?? null
  expect(await edit()).toEqual({ displayName: "Aya Koné", photoUrl: accountPhotoUrl(student.user.public_id, version) })
  expect(version).not.toBeNull()

  const before = await files()
  expect((await student.delete("/api/profile/photo")).json).toEqual(flash("Ta photo est retirée."))
  expect(await stored(student)).toBeNull()
  expect(await files()).toBe(before - 1)
  // Rien à retirer : dit comme tel, jamais « photo retirée », et rien au journal.
  expect((await student.delete("/api/profile/photo")).json).toEqual(flash("Tu n'as pas de photo à retirer.", "info"))
  expect(await audits(student, "profile.photo_removed")).toHaveLength(1)
})

it("un JPEG de téléphone avec une image cachée après la sienne est stocké sans elle", async () => {
  const student = await signInAs("student")
  expect((await change(student, await fixture("hostile/motion_photo_trailer.jpg"))).status).toBe(200)
  expect(Buffer.from((await stored(student))?.data ?? []).equals(await fixture("photo.jpg"))).toBe(true)
})

it("aucun fichier, un PDF, une image trop lourde, trop large ou abîmée : 422 sous le champ, rien de stocké", async () => {
  const student = await signInAs("student")
  const heavy = Buffer.concat([Buffer.from([0xff, 0xd8]), Buffer.alloc(1_048_577)])
  const format = "La photo est en JPEG, PNG ou WebP."
  const cases: [string, Uint8Array, string, string][] = [
    ["PDF", await fixture("document.pdf"), "image/jpeg", format],
    ["lourde", heavy, "image/jpeg", "La photo pèse 1 Mo au plus."],
    ["large", await fixture("too_wide.png"), "image/png", "La photo mesure 1024 pixels de côté au plus."],
    ["tronquée", await fixture("hostile/truncated.webp"), "image/webp", format],
    ["bombe", await fixture("hostile/bomb_header.webp"), "image/webp", format],
    ["corrompue", await fixture("hostile/corrupt.webp"), "image/webp", format],
    ["Exif caché", await fixture("hostile/bypass_exif.jpg"), "image/jpeg", format],
  ]
  for (const [name, bytes, type, message] of cases) {
    const { status, json } = await change(student, bytes, type)
    expect([status, json], name).toEqual([422, { errors: { photo: [message] } }])
  }
  // Sans fichier, un texte à la place du fichier, ou du JSON : une photo manquante, jamais une erreur du serveur.
  for (const body of [upload({}), upload({ photo: "forged" }), { photo: "forged" }]) {
    const { status, json } = await student.patch("/api/profile/photo", body)
    expect([status, json]).toEqual([422, { errors: { photo: ["Aucune photo n'est choisie."] } }])
  }
  expect(await stored(student)).toBeNull()
  expect(await audits(student, "profile.photo_changed")).toEqual([])
})

it("des octets de remplissage ne font pas passer l'Exif", async () => {
  const student = await signInAs("student")
  expect((await change(student, await fixture("hostile/bypass_fill.jpg"))).status).toBe(200)
  const bytes = Buffer.from((await stored(student))?.data ?? [])
  expect([bytes.length > 0, bytes.includes("Exif"), bytes.includes("SECRETCAM")]).toEqual([true, false, false])
})

it("aucun identifiant n'est lu : toujours le compte de la session ; la direction est vouvoyée", async () => {
  const [other, admin] = [await signInAs("student"), await signInAs("school_admin")]
  await change(other, await fixture("photo.jpg"))
  const fields = { user_id: String(other.user.id), user_public_id: other.user.public_id }
  expect((await change(admin, await fixture("photo.png"), "image/png", fields)).json).toEqual(flash("Votre photo est enregistrée."))
  expect((await stored(admin))?.contentType).toBe("image/png")
  await admin.delete(`/api/profile/photo?user_id=${other.user.id}`)
  expect(await stored(admin)).toBeNull()
  expect((await stored(other))?.contentType).toBe("image/jpeg")
})
