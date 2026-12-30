import { db } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { expect, it } from "vitest"
import { PinRecoveryRepository } from "#server/infrastructure/identity/repositories/pin-recovery-repository.ts"
import { AT, after, MINUTE, person, student, withDatabase } from "./support.ts"

const repository = new PinRecoveryRepository()
const [A, B] = ["a".repeat(64), "b".repeat(64)]
const EXPIRES = after(15 * MINUTE)
const setup = async () => ({ userId: (await student()).id, issuedById: (await person("teacher")).id })
const issue = (accounts: { userId: number; issuedById: number }, codeDigest = A) =>
  repository.issue({ ...accounts, codeDigest, expiresAt: EXPIRES, at: AT })
const activeId = async (userId: number) => (await repository.activeFor({ userId }))?.id ?? 0
const codes = (userId: number) => db().selectFrom("pin_recovery_codes").selectAll().where("user_id", "=", userId).orderBy("id").execute()

withDatabase()

it(
  "issue garde le code, activeFor le rend ; sans code actif, null",
  inRollback(async () => {
    const accounts = await setup()
    expect(await repository.activeFor(accounts)).toBeNull()
    expect(await issue(accounts)).toBe(true)
    const code = await repository.activeFor(accounts)
    expect(code).toMatchObject({ userId: accounts.userId, codeDigest: A, expiresAt: EXPIRES, failedAttempts: 0 })
    expect(code?.status({ now: AT })).toBe("usable")
  }),
)

it(
  "émettre à nouveau révoque le code précédent",
  inRollback(async () => {
    const accounts = await setup()
    await issue(accounts, A)
    await issue(accounts, B)
    expect((await repository.activeFor(accounts))?.codeDigest).toBe(B)
    expect((await codes(accounts.userId)).map((code) => code.revoked_at)).toEqual([AT, null])
  }),
)

it(
  "recordFailure compte, et révoque le code au cinquième échec",
  inRollback(async () => {
    const accounts = await setup()
    await issue(accounts)
    const id = await activeId(accounts.userId)
    for (const expected of [1, 2, 3, 4]) expect(await repository.recordFailure({ id, at: AT })).toBe(expected)
    expect(await activeId(accounts.userId)).toBe(id)
    expect(await repository.recordFailure({ id, at: AT })).toBe(5)
    expect(await repository.activeFor(accounts)).toBeNull()
    expect(await repository.recordFailure({ id, at: after(MINUTE) })).toBe(6)
    expect((await codes(accounts.userId))[0]?.revoked_at).toEqual(AT)
  }),
)

it(
  "consume marque le code utilisé, une seule fois ; jamais un code révoqué",
  inRollback(async () => {
    const accounts = await setup()
    await issue(accounts)
    const id = await activeId(accounts.userId)
    expect(await repository.consume({ id, at: AT })).toBe(true)
    expect(await repository.activeFor(accounts)).toBeNull()
    expect(await repository.consume({ id, at: after(MINUTE) })).toBe(false)
    expect((await codes(accounts.userId))[0]?.used_at).toEqual(AT)
    await issue(accounts, A)
    const revoked = await activeId(accounts.userId)
    await issue(accounts, B)
    expect(await repository.consume({ id: revoked, at: AT })).toBe(false)
  }),
)

it(
  "destroyAllFor retire tous les codes du compte, actifs ou non, et aucun autre",
  inRollback(async () => {
    const accounts = await setup()
    await issue(accounts, A)
    await issue(accounts, B)
    const other = await create("pin_recovery_codes")
    expect(await repository.destroyAllFor(accounts)).toBe(2)
    expect(await codes(accounts.userId)).toEqual([])
    expect(await codes(other.user_id)).toHaveLength(1)
  }),
)
