import { expect, test } from "vitest"
import { PersonNameInput } from "../../../src/identity/dtos/person-name-input.ts"
import { UpdateSelfPolicy } from "../../../src/identity/policies/update-self-policy.ts"
import { UpdateOwnName } from "../../../src/identity/use-cases/update-own-name.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { actor, codeOf, errorKeys, FakeTransaction, fakeAudit, fakeUsers, granted, user } from "../fakes.ts"

const NOW = new Date("2026-09-27T12:00:00Z")

async function rename(lastName: string, firstName: string, by = actor("student", 3)) {
  const [users, auditLog, transaction] = [fakeUsers([], { updateName: async () => true }), fakeAudit(), new FakeTransaction()]
  const useCase = new UpdateOwnName({ users, auditLog, transaction, policy: new UpdateSelfPolicy(), clock: fixedClock(NOW) })
  const owner = user("student", 3, { firstName: "Aya", lastName: "Koné" })
  const result = await useCase.call({ actor: by, user: owner, dto: new PersonNameInput({ lastName, firstName }), ip: "1.2.3.4" })
  return { result, users, auditLog, transaction }
}

test("le nouveau nom est écrit et audité avec l'ancien et le nouveau, en une transaction", async () => {
  const { result, users, auditLog, transaction } = await rename(" Koné ", "Aya  Marie")
  granted(result)
  expect(users.received("updateName")).toEqual([{ userId: 3, firstName: "Aya Marie", lastName: "Koné" }])
  const metadata = {
    previous: { first_name: "Aya", last_name: "Koné" },
    current: { first_name: "Aya Marie", last_name: "Koné" },
  }
  expect(auditLog.received("record")).toEqual([
    { action: "profile.name_changed", actorId: 3, at: NOW, subjectType: "User", subjectId: 3, metadata, ip: "1.2.3.4" },
  ])
  expect(transaction.calls).toBe(1)
})

test("un autre compte est refusé avant toute vérification", async () => {
  const { result, users } = await rename("", "", actor("teacher", 4))
  expect(codeOf(result)).toBe("forbidden")
  expect(users.called).toEqual([])
})

test.each([
  ["vide", "", "Aya", "last_name"],
  ["en espaces", "   ", "Aya", "last_name"],
  ["trop long", "a".repeat(51), "Aya", "last_name"],
  ["au prénom trop long", "Koné", "b".repeat(81), "first_name"],
  ["avec un chiffre", "Koné", "Aya 2", "first_name"],
])("un nom %s est refusé avec ses erreurs, et rien n'est écrit", async (_title, lastName, firstName, field) => {
  const { result, users, auditLog } = await rename(lastName, firstName)
  expect(codeOf(result)).toBe("invalid")
  expect(errorKeys(result)).toEqual([field])
  expect([...users.called, ...auditLog.called]).toEqual([])
})

test("le même nom réussit sans rien écrire ni auditer", async () => {
  const { result, users, auditLog } = await rename("Koné", " Aya ")
  expect(codeOf(result)).toBe("ok")
  expect([...users.called, ...auditLog.called]).toEqual([])
})
