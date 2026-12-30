import { db, transaction } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { DeletionRequest } from "@lnclass/domain/identity/entities/deletion-request"
import type { CalendarDate } from "@lnclass/domain/shared/calendar-date"
import { expect, it } from "vitest"
import { DeletionRequestRepository } from "#server/infrastructure/identity/repositories/deletion-request-repository.ts"
import { AT, after, MINUTE, person, student, withDatabase } from "./support.ts"

const repository = new DeletionRequestRepository()
const RECEIVED = "2026-09-20" as CalendarDate
const setup = async () => ({ admin: await person("team"), user: await student() })
type Setup = Awaited<ReturnType<typeof setup>>
const record = ({ admin, user }: Setup, requestedOn = RECEIVED) =>
  repository.record({ userId: user.id, requestedOn, recordedById: admin.id, at: AT })
const recorded = async (given: Setup, requestedOn?: CalendarDate): Promise<DeletionRequest> => {
  const result = await record(given, requestedOn)
  if (!result.ok) throw new Error(result.code)
  return result.value
}
const rows = (userId: number) =>
  db().selectFrom("account_deletion_requests").selectAll().where("user_id", "=", userId).orderBy("id").execute()

withDatabase()

it(
  "record écrit une demande en attente, avec sa date de réception et son auteur, relue telle quelle",
  inRollback(async () => {
    const given = await setup()
    const request = await recorded(given)
    expect(request).toEqual(new DeletionRequest({ id: request.id, userId: given.user.id, requestedOn: RECEIVED, status: "pending" }))
    expect(await repository.pendingFor({ userId: given.user.id })).toEqual(request)
    expect(await rows(given.user.id)).toMatchObject([
      { recorded_by_id: given.admin.id, closed_at: null, closed_by_id: null, created_at: AT, updated_at: AT },
    ])
    expect(await repository.pendingFor({ userId: (await student()).id })).toBeNull()
  }),
)

it(
  "une seconde demande en attente du même compte est un conflit, sans casser la transaction englobante",
  inRollback(async () => {
    const given = await setup()
    await record(given)
    await transaction(async () => {
      expect(await record(given)).toMatchObject({ code: "conflict", errors: { base: ["already_pending"] } })
      expect((await record({ ...given, user: await student() })).ok).toBe(true)
    })
    expect(await rows(given.user.id)).toHaveLength(1)
  }),
)

it(
  "close clôt la demande en attente une fois, par qui et quand ; une nouvelle peut suivre",
  inRollback(async () => {
    const given = await setup()
    const [userId, other] = [given.user.id, await person("team")]
    const pending = await recorded(given)
    const at = after(MINUTE)
    expect(await repository.close({ userId, status: "cancelled", closedById: other.id, at })).toEqual(pending.with({ status: "cancelled" }))
    expect(await rows(userId)).toMatchObject([{ status: "cancelled", closed_at: at, closed_by_id: other.id, updated_at: at }])
    expect(await repository.pendingFor({ userId })).toBeNull()
    expect(await repository.close({ userId, status: "processed", closedById: other.id, at })).toBeNull()
    await recorded(given, "2026-10-01" as CalendarDate)
    expect((await repository.close({ userId, status: "processed", closedById: given.admin.id, at }))?.status).toBe("processed")
    expect((await rows(userId)).map((row) => row.status)).toEqual(["cancelled", "processed"])
  }),
)

it(
  "la base refuse un statut inconnu, une clôture sans date ni auteur, une attente qui en a",
  inRollback(async () => {
    const { admin, user } = await setup()
    const base = { user_id: user.id, requested_on: RECEIVED, recorded_by_id: admin.id }
    const refused = [
      { status: "deleted" },
      { status: "processed" },
      { status: "processed", closed_at: AT },
      { status: "pending", closed_at: AT, closed_by_id: admin.id },
    ]
    for (const attributes of refused) {
      const write = () => create("account_deletion_requests", { ...base, ...attributes })
      await expect(transaction(write, { requiresNew: true })).rejects.toMatchObject({ code: "23514" })
    }
  }),
)

it(
  "la demande retient son compte et ceux qui l'ont traitée (RESTRICT)",
  inRollback(async () => {
    const given = await setup()
    await record(given)
    await repository.close({ userId: given.user.id, status: "cancelled", closedById: given.admin.id, at: AT })
    for (const { id } of [given.user, given.admin]) {
      const remove = () => db().deleteFrom("users").where("id", "=", id).execute()
      await expect(transaction(remove, { requiresNew: true })).rejects.toMatchObject({ code: expect.stringMatching(/^(23503|23001)$/) })
    }
    expect(await rows(given.user.id)).toHaveLength(1)
  }),
)
