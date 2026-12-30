import { db, transaction } from "@lnclass/db"
import { expect, it } from "vitest"
import { PinRecoveryRepository } from "#server/infrastructure/identity/repositories/pin-recovery-repository.ts"
import { AT, after, MINUTE, person, secondWaitsForFirst, student, withDatabase } from "./support.ts"

// Vraies transactions concurrentes : jamais dans inRollback, qui tient tout sur une seule connexion.
const repository = new PinRecoveryRepository()
const [A, B] = ["a".repeat(64), "b".repeat(64)]
const setup = async () => ({ userId: (await student()).id, issuedById: (await person("teacher")).id })
const issue = (accounts: { userId: number; issuedById: number }, codeDigest: string) => () =>
  transaction(() => repository.issue({ ...accounts, codeDigest, expiresAt: after(15 * MINUTE), at: AT }))
const codes = (userId: number) =>
  db()
    .selectFrom("pin_recovery_codes")
    .select(["code_digest", "used_at", "revoked_at"])
    .where("user_id", "=", userId)
    .orderBy("id")
    .execute()

withDatabase()

it("deux demandes au même instant : l'une après l'autre, le dernier code gagne", async () => {
  const accounts = await setup()
  await expect(secondWaitsForFirst(issue(accounts, A), issue(accounts, B))).resolves.toBe(true)
  expect(await codes(accounts.userId)).toEqual([
    { code_digest: A, used_at: null, revoked_at: AT },
    { code_digest: B, used_at: null, revoked_at: null },
  ])
})

it("le même code juste envoyé deux fois au même instant ne sert qu'une fois", async () => {
  const accounts = await setup()
  await issue(accounts, A)()
  const id = (await repository.activeFor(accounts))?.id ?? 0
  const [first, second] = [AT, after(MINUTE)]
  const consumed = await secondWaitsForFirst(
    async () => expect(await repository.consume({ id, at: first })).toBe(true),
    () => repository.consume({ id, at: second }),
  )
  expect(consumed).toBe(false)
  expect((await codes(accounts.userId))[0]?.used_at).toEqual(first)
})

it("un code révoqué au même instant par une nouvelle demande ne sert plus", async () => {
  const accounts = await setup()
  await issue(accounts, A)()
  const id = (await repository.activeFor(accounts))?.id ?? 0
  expect(await secondWaitsForFirst(issue(accounts, B), () => repository.consume({ id, at: AT }))).toBe(false)
})
