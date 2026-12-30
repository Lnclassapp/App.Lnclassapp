// Deux gestes au même instant sur un compte. Hors d'inRollback : un verrou ne se voit qu'entre deux vraies transactions.
import { db, transaction } from "@lnclass/db"
import { expect, it } from "vitest"
import { DeletionRequestRepository } from "#server/infrastructure/identity/repositories/deletion-request-repository.ts"
import { KnownDeviceRepository } from "#server/infrastructure/identity/repositories/known-device-repository.ts"
import { AT, after, MINUTE, person, secondWaitsForFirst, student, withDatabase } from "./support.ts"

withDatabase()

const devices = new KnownDeviceRepository()
/** L'empreinte d'un jeton d'appareil fictif, unique dans ce fichier. */
const digest = (letter: string) => letter.repeat(64)
const remember = (userId: number, on: string, previous: string | null = null) =>
  transaction(() =>
    devices.remember({ tokenDigest: digest(on), userId, at: AT, previousDigest: previous === null ? null : digest(previous) }),
  )
const usersOn = async (on: string) =>
  (await devices.findByTokenDigest({ tokenDigest: digest(on), at: AT }))?.accounts.map((account) => account.userId)

it("deux connexions renouvellent le même appareil : aucune ne perd son jeton", async () => {
  const [first, second] = [(await student()).id, (await student()).id]
  await remember(first, "a")
  await secondWaitsForFirst(
    () => remember(first, "b", "a"),
    () => remember(second, "c", "a"),
  )
  expect(await usersOn("a")).toBeUndefined()
  expect(await usersOn("b")).toEqual([first])
  expect(await usersOn("c")).toEqual([second])
})

it("le même élève se connecte deux fois sur un appareil connu : un seul compte retenu, aucune erreur", async () => {
  const [owner, pupil] = [(await student()).id, (await student()).id]
  await remember(owner, "d")
  await secondWaitsForFirst(
    () => remember(pupil, "d"),
    () => remember(pupil, "d"),
  )
  expect((await usersOn("d"))?.toSorted()).toEqual([owner, pupil].toSorted())
})

it("deux clôtures de la même demande de suppression : la première tranche, la seconde ne trouve plus rien", async () => {
  const requests = new DeletionRequestRepository()
  const [user, admin] = [await student(), await person("team")]
  await requests.record({ userId: user.id, requestedOn: "2026-11-12", recordedById: admin.id, at: AT })
  const close = (status: "processed" | "cancelled", closedById: number, at: Date) =>
    transaction(() => requests.close({ userId: user.id, status, closedById, at }))
  const second = await secondWaitsForFirst(
    () => close("cancelled", user.id, AT),
    () => close("processed", admin.id, after(MINUTE)),
  )
  expect(second).toBeNull()
  const rows = await db().selectFrom("account_deletion_requests").selectAll().where("user_id", "=", user.id).execute()
  expect(rows).toMatchObject([{ status: "cancelled", closed_by_id: user.id, closed_at: AT }])
})
