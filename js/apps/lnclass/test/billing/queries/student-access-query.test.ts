import type { UsersTable } from "@lnclass/db"
import { create, inRollback, nextNumber, useTestDatabase } from "@lnclass/db/testing"
import { Offer } from "@lnclass/domain/billing/entities/offer"
import type { Insertable } from "kysely"
import { afterAll, afterEach, beforeAll, beforeEach, expect, test } from "vitest"
import { StudentAccessQuery } from "#server/infrastructure/billing/queries/student-access-query.ts"

let drop = async () => {}
beforeAll(async () => {
  drop = (await useTestDatabase()).drop
})
afterAll(() => drop())

const offer = Offer as { BETA_ENDS_ON: string | null }
const beta = offer.BETA_ENDS_ON
beforeEach(() => {
  offer.BETA_ENDS_ON = "2026-11-09"
})
afterEach(() => {
  offer.BETA_ENDS_ON = beta
})

const check = (title: string, body: () => Promise<void>) => test(title, inRollback(body))
const account = (created: string, given: Partial<Insertable<UsersTable>> = {}) =>
  create("users", { created_at: new Date(`${created}T08:00:00Z`), ...given })
const access = (studentId: number, on: string) => new StudentAccessQuery().call({ studentId, at: new Date(`${on}T12:00:00Z`) })

check("un élève créé le 9 novembre est gratuit le 15 et bloqué le 16", async () => {
  const { id } = await account("2026-11-09")
  expect(await access(id, "2026-11-15")).toMatchObject({ status: "free", daysLeft: 1 })
  expect((await access(id, "2026-11-16")).status).toBe("blocked")
})

check("un compte antérieur à la mise en ligne compte ses 7 jours depuis le 9 novembre", async () => {
  const { id } = await account("2026-10-01")
  expect([(await access(id, "2026-11-15")).status, (await access(id, "2026-11-16")).status]).toEqual(["free", "blocked"])
})

check("une carte activée abonne l'élève jusqu'à la fin de l'offre ; une carte annulée ne donne rien", async () => {
  const { id } = await account("2026-10-01")
  const card = { serial: nextNumber(), code: "code-a", student_id: id, activated_at: new Date("2026-11-20T10:00:00Z") }
  const cancelled = { cancelled_at: new Date("2026-11-21T10:00:00Z"), cancelled_by_id: (await create("users", { role: "team" })).id }
  await create("billing_activation_cards", { ...card, state: "cancelled", valid_until: "2027-07-31", ...cancelled })
  expect((await access(id, "2026-12-01")).status).toBe("blocked")
  await create("billing_activation_cards", { ...card, serial: nextNumber(), code: "code-b", state: "activated", valid_until: "2027-07-31" })
  expect(await access(id, "2026-12-01")).toMatchObject({ status: "subscribed", subscribedUntil: "2027-07-31" })
  expect([(await access(id, "2027-07-31")).status, (await access(id, "2027-08-01")).status]).toEqual(["subscribed", "blocked"])
})

check("un enseignant, un membre de l'équipe ou un compte inconnu ne sont jamais bloqués", async () => {
  const ids = [0]
  for (const role of ["teacher", "team"]) ids.push((await account("2025-01-01", { role })).id)
  for (const id of ids) expect((await access(id, "2027-01-01")).status).toBe("subscribed")
})

check("bêta ouverte : un élève ancien n'est pas bloqué, un enseignant reste sans restriction", async () => {
  offer.BETA_ENDS_ON = null
  expect((await access((await account("2026-10-01")).id, "2027-01-16")).status).toBe("beta")
  expect((await access((await account("2026-10-01", { role: "teacher" })).id, "2027-01-16")).status).toBe("subscribed")
})
