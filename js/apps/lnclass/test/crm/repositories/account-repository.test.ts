import { db } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { Account } from "@lnclass/domain/crm/entities/account"
import { expect, test } from "vitest"
import { AccountRepository } from "#server/infrastructure/crm/repositories/account-repository.ts"
import { race, rows, testDatabase } from "./support.ts"

testDatabase()
const accounts = new AccountRepository()
const AT = new Date("2026-11-06T09:00:00Z")

const setup = async () => {
  const school = await create("schools")
  const owner = await create("users", { role: "team", team_role: "field" })
  return { schoolId: school.id, ownerId: owner.id, blank: Account.blank(school.id) }
}

test(
  "une école jamais suivie n'a pas de ligne",
  inRollback(async () => {
    expect(await accounts.findBySchoolId({ schoolId: (await setup()).schoolId })).toBeNull()
  }),
)

test(
  "la première écriture crée la ligne, les suivantes la modifient ; sans changement, updated_at reste",
  inRollback(async () => {
    const { schoolId, ownerId, blank } = await setup()
    const account = blank.with({ stage: "demo_done", ownerId, stageChangedAt: AT })
    expect(await accounts.save({ account })).toEqual({ ok: true, value: account })
    expect(await accounts.findBySchoolId({ schoolId })).toEqual(account)

    await db().updateTable("crm_accounts").set({ updated_at: AT }).execute()
    await accounts.save({ account })
    expect(await rows("crm_accounts")).toMatchObject([{ updated_at: AT }])

    await accounts.save({ account: account.with({ stage: "subscribed", ownerId: null }) })
    const [row, ...others] = await rows("crm_accounts")
    expect(others).toEqual([])
    expect(row).toMatchObject({ stage: "subscribed", owner_id: null, stage_changed_at: AT })
    expect(row?.updated_at).not.toEqual(AT)
  }),
)

test("deux premières écritures simultanées : la perdante est un conflit, pas une exception", async () => {
  const { schoolId, ownerId, blank } = await setup()
  const [winner, loser] = await race(
    () => accounts.save({ account: blank.with({ ownerId }) }),
    () => accounts.save({ account: blank }),
  )
  expect(winner.ok).toBe(true)
  expect(loser).toEqual({ ok: false, code: "conflict", errors: { base: ["write_failed"] } })
  expect(await accounts.findBySchoolId({ schoolId })).toMatchObject({ ownerId })
})

test(
  "sans date d'étape : maintenant à la première écriture, celle de la ligne ensuite",
  inRollback(async () => {
    const { schoolId, ownerId, blank } = await setup()
    await accounts.save({ account: blank.with({ ownerId }) })
    const first = await accounts.findBySchoolId({ schoolId })
    expect(Math.abs((first?.stageChangedAt?.getTime() ?? 0) - Date.now())).toBeLessThan(5_000)

    await accounts.save({ account: blank })
    expect((await accounts.findBySchoolId({ schoolId }))?.stageChangedAt).toEqual(first?.stageChangedAt)
  }),
)

test(
  "« perdue » sans motif est refusée et rien n'est écrit",
  inRollback(async () => {
    const { schoolId, blank } = await setup()
    const result = await accounts.save({ account: blank.with({ stage: "lost" }) })
    expect(result).toEqual({ ok: false, code: "invalid", errors: { lost_reason: ["blank"] } })
    expect(await accounts.findBySchoolId({ schoolId })).toBeNull()
  }),
)
