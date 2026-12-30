import { expect, test } from "vitest"
import { UpdateSelfPolicy } from "../../../src/identity/policies/update-self-policy.ts"
import { RemoveOwnPhoto } from "../../../src/identity/use-cases/remove-own-photo.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { actor, codeOf, FakeTransaction, fakeAudit, fakePhotos, granted, PHOTO, user } from "../fakes.ts"

const NOW = new Date("2026-09-28T12:00:00Z")

async function remove({ by = actor("student", 3), hasPhoto = true } = {}) {
  const [photos, auditLog, transaction] = [fakePhotos(new Map(hasPhoto ? [[3, PHOTO]] : [])), fakeAudit(), new FakeTransaction()]
  const useCase = new RemoveOwnPhoto({ photos, auditLog, transaction, policy: new UpdateSelfPolicy(), clock: fixedClock(NOW) })
  const result = await useCase.call({ actor: by, user: user("student", 3, { firstName: "Aya", lastName: "Koné" }), ip: "1.2.3.4" })
  return { result, photos, auditLog, transaction }
}

test("la photo est effacée et le retrait audité, en une transaction ; le résultat dit qu'une photo a été retirée", async () => {
  const { result, photos, auditLog, transaction } = await remove()
  expect(granted(result)).toBe(true)
  expect(await photos.read({ userId: 3 })).toBeNull()
  expect(auditLog.received("record")).toEqual([
    { action: "profile.photo_removed", actorId: 3, at: NOW, subjectType: "User", subjectId: 3, ip: "1.2.3.4" },
  ])
  expect(transaction.calls).toBe(1)
})

test("sans photo : succès, rien d'effacé ni d'audité", async () => {
  const { result, photos, auditLog } = await remove({ hasPhoto: false })
  expect(granted(result)).toBe(false)
  expect(photos.received("remove")).toEqual([])
  expect(auditLog.called).toEqual([])
})

test("un autre compte est refusé et la photo reste", async () => {
  const { result, photos, auditLog } = await remove({ by: actor("team", 7) })
  expect(codeOf(result)).toBe("forbidden")
  expect(await photos.read({ userId: 3 })).toEqual(PHOTO)
  expect(auditLog.called).toEqual([])
})
