import { expect, test } from "vitest"
import type { Actor } from "../../../src/identity/entities/actor.ts"
import { ResetSecondFactorPolicy } from "../../../src/identity/policies/reset-second-factor-policy.ts"
import type { SecondFactorRepositoryPort } from "../../../src/identity/ports/second-factor-repository-port.ts"
import { ResetSecondFactor } from "../../../src/identity/use-cases/reset-second-factor.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { actor, codeOf, FakeTransaction, fake, fakeAudit, fakeSessions, fakeUsers, granted, user } from "../fakes.ts"

const NOW = new Date("2026-09-26T10:00:00Z")
const ADMIN = actor("team", 7, { teamRole: "admin" })
const MEMBER = user("team", 8, { publicId: "team8", teamRole: "content", contact: "0700000008" })
const SELF = user("team", 7, { publicId: "team7", teamRole: "admin" })
const TEACHER = user("teacher", 9, { publicId: "tea9" })

async function reset(by: Actor | null = ADMIN, target = "team8") {
  const ports = {
    users: fakeUsers([MEMBER, SELF, TEACHER]),
    secondFactors: fake<SecondFactorRepositoryPort>({ reset: async () => true }),
    sessions: fakeSessions(),
    auditLog: fakeAudit(),
    transaction: new FakeTransaction(),
  }
  const useCase = new ResetSecondFactor({ ...ports, policy: new ResetSecondFactorPolicy(), clock: fixedClock(NOW) })
  return { ...ports, result: await useCase.call({ actor: by, targetPublicId: target }) }
}

test("le second facteur et toutes les sessions du membre sont retirés en une transaction, et audités", async () => {
  const { result, secondFactors, sessions, auditLog, transaction } = await reset()
  expect(granted(result)).toBe(MEMBER)
  expect(secondFactors.received("reset")).toEqual([{ userId: 8 }])
  expect(sessions.received("destroyAllFor")).toEqual([{ userId: 8 }])
  expect(auditLog.received("record")).toEqual([{ action: "totp.reset", actorId: 7, at: NOW, subjectType: "User", subjectId: 8 }])
  expect(transaction.calls).toBe(1)
})

test.each<[string, Actor | null, string, string]>([
  ["son propre second facteur", ADMIN, "team7", "forbidden"],
  ["un compte hors de l'équipe", ADMIN, "tea9", "forbidden"],
  ["un acteur d'un autre rôle", actor("teacher", 3), "team8", "forbidden"],
  ["un visiteur", null, "team8", "forbidden"],
  ["un compte inconnu", ADMIN, "inconnu", "not_found"],
])("%s : refus, sans écriture", async (_title, by, target, code) => {
  const { result, secondFactors, sessions, auditLog, transaction } = await reset(by, target)
  expect(codeOf(result)).toBe(code)
  expect([...secondFactors.called, ...sessions.called, ...auditLog.called]).toEqual([])
  expect(transaction.calls).toBe(0)
})
