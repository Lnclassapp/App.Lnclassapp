// Deux gestes au même instant sur une carte d'activation. Hors d'inRollback : un verrou ne se voit qu'entre deux vraies transactions.
import { create } from "@lnclass/db/testing"
import { activeRecordEncryption } from "@lnclass/rails-compat"
import { expect, test } from "vitest"
import { CardRepository } from "#server/infrastructure/billing/repositories/card-repository.ts"
import { race, testDatabase } from "../../crm/repositories/support.ts"

testDatabase()

const AT = new Date("2026-11-12T10:00:00Z")
const { deterministic: codes } = activeRecordEncryption({
  primaryKey: "cle-primaire-fictive-de-test-0000",
  deterministicKey: "cle-deterministe-fictive-test-000",
  keyDerivationSalt: "sel-fictif-de-test-00000000000000",
})
const repository = new CardRepository({ codes })

/** Une carte remise, un élève et l'équipe. */
async function setup() {
  const team = await create("users", { role: "team" })
  const point = await create("billing_relay_points")
  const input = { relayPointId: point.id, quantity: 1, unitPriceXof: 10_000, validUntil: "2027-07-31", createdById: team.id, at: AT }
  const card = (await repository.createBatch(input)).cards[0]
  if (!card?.id || !card.code || !card.serial) throw new Error("carte absente")
  const { id: cardId, code, serial } = card
  return {
    code,
    student: (await create("users")).id,
    activate: (studentId: number) => repository.activate({ cardId, studentId, schoolId: null, at: AT }),
    cancel: () => repository.cancel({ cardId, byId: team.id, reason: "perdue", at: AT }),
    stored: () => repository.findBySerial({ serial }),
  }
}

test("deux élèves, une carte : un seul est abonné, l'autre lit que la carte a servi", async () => {
  const { student, activate, stored } = await setup()
  const other = (await create("users")).id
  const [first, second] = await race(
    () => activate(student),
    () => activate(other),
  )
  expect(first.ok).toBe(true)
  expect(second).toMatchObject({ ok: false, code: "conflict", errors: { base: ["card_used"] } })
  expect(await stored()).toMatchObject({ state: "activated", studentId: student })
  expect(await repository.subscribedUntil({ studentId: other })).toBeNull()
})

test("la carte s'active pendant que l'équipe l'annule : elle reste activée", async () => {
  const { student, activate, cancel, stored } = await setup()
  const [activated, cancelled] = await race(() => activate(student), cancel)
  expect(activated.ok).toBe(true)
  expect(cancelled).toMatchObject({ ok: false, code: "conflict", errors: { base: ["card_activated"] } })
  expect(await stored()).toMatchObject({ state: "activated", studentId: student, cancelledAt: null, cancelReason: null })
})

test("l'équipe annule la carte pendant que l'élève l'active : elle reste annulée", async () => {
  const { student, activate, cancel, stored } = await setup()
  const [cancelled, activated] = await race(cancel, () => activate(student))
  expect(cancelled.ok).toBe(true)
  expect(activated).toMatchObject({ ok: false, code: "invalid", errors: { base: ["card_cancelled"] } })
  expect(await stored()).toMatchObject({ state: "cancelled", studentId: null, activatedAt: null })
})

test("lockByCode attend l'activation en cours, et lit la carte déjà activée", async () => {
  const { code, student, activate } = await setup()
  const [, seen] = await race(
    () => activate(student),
    () => repository.lockByCode({ code }),
  )
  expect(seen).toMatchObject({ state: "activated", studentId: student })
})

test("lockByCode garde la carte : l'activation suivante attend", async () => {
  const { code, student, activate } = await setup()
  const [locked, activated] = await race(
    () => repository.lockByCode({ code }),
    () => activate(student),
  )
  expect(locked).toMatchObject({ state: "issued" })
  expect(activated.ok).toBe(true)
})
