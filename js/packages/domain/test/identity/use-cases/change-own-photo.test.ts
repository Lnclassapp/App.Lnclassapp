import { expect, test } from "vitest"
import { ProfilePhotoInput } from "../../../src/identity/dtos/profile-photo-input.ts"
import { UpdateSelfPolicy } from "../../../src/identity/policies/update-self-policy.ts"
import { ChangeOwnPhoto } from "../../../src/identity/use-cases/change-own-photo.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { ImageHeader } from "../../../src/shared/image-header.ts"
import { actor, codeOf, FakeTransaction, fakeAudit, fakePhotos, granted, photoFile, refusal, user } from "../fakes.ts"

const NOW = new Date("2026-09-28T12:00:00Z")
const OWNER = user("student", 3, { firstName: "Aya", lastName: "Koné" })

function setup(by = actor("student", 3)) {
  const [photos, auditLog, transaction] = [fakePhotos(), fakeAudit(), new FakeTransaction()]
  const useCase = new ChangeOwnPhoto({ photos, auditLog, transaction, policy: new UpdateSelfPolicy(), clock: fixedClock(NOW) })
  const change = (name: string | null) =>
    useCase.call({ actor: by, user: OWNER, dto: new ProfilePhotoInput({ photo: name === null ? null : photoFile(name) }), ip: "1.2.3.4" })
  return { photos, auditLog, transaction, change }
}

test("une petite photo est gardée sans son Exif, auditée avec son format, son poids et sa taille, en une transaction", async () => {
  const { photos, auditLog, transaction, change } = setup()
  granted(await change("photo_exif.jpg"))
  const stored = await photos.read({ userId: 3 })
  if (!stored) throw new Error("aucune photo gardée")
  expect(stored.contentType).toBe("image/jpeg")
  expect(ImageHeader.read(stored.data)?.metadata).toBe(false)
  const metadata = { content_type: "image/jpeg", byte_size: stored.data.length, width: 64, height: 48, replaced: false }
  expect(auditLog.received("record")).toEqual([
    { action: "profile.photo_changed", actorId: 3, at: NOW, subjectType: "User", subjectId: 3, metadata, ip: "1.2.3.4" },
  ])
  expect(transaction.calls).toBe(1)
})

test("une seconde photo remplace la première, et l'audit le dit", async () => {
  const { photos, auditLog, change } = setup()
  await change("photo.jpg")
  await change("photo_lossy.webp")
  expect((await photos.read({ userId: 3 }))?.contentType).toBe("image/webp")
  expect(auditLog.received("record")).toMatchObject([{ metadata: { replaced: false } }, { metadata: { replaced: true } }])
})

test("un autre compte est refusé avant même de lire le fichier", async () => {
  const { photos, change } = setup(actor("team", 4))
  expect(codeOf(await change(null))).toBe("forbidden")
  expect(photos.called).toEqual([])
})

test.each([
  ["aucun fichier", null, "blank"],
  ["un PDF", "document.pdf", "unsupported"],
  ["une image trop large", "too_wide.png", { code: "too_wide", count: 1024 }],
])("%s : invalide, rien n'est gardé ni audité", async (_title, name, error) => {
  const { photos, auditLog, transaction, change } = setup()
  expect(refusal(await change(name))).toEqual(["invalid", { photo: [error] }])
  expect([...photos.called, ...auditLog.called]).toEqual([])
  expect(transaction.calls).toBe(0)
})
