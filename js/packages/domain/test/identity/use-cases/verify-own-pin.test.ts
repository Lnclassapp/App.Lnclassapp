import { expect, test } from "vitest"
import { UpdateSelfPolicy } from "../../../src/identity/policies/update-self-policy.ts"
import { Authenticate } from "../../../src/identity/use-cases/authenticate.ts"
import { VerifyOwnPin } from "../../../src/identity/use-cases/verify-own-pin.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { actor, codeOf, DAY, fakeAttempts, fakeAudit, fakeUsers, HOUR, later, MINUTE, outcomes, refusal, user } from "../fakes.ts"

const NOW = new Date("2026-09-27T12:00:00Z")
const LOCKED = ["locked", { retry_after: ["until_recovery"] }]

async function verify(pin: string, { attempts = fakeAttempts(), by = actor("student", 3) } = {}) {
  const owner = user("student", 3, { contact: "0701020304" })
  const [users, auditLog] = [fakeUsers([owner]), fakeAudit()]
  const useCase = new VerifyOwnPin({ users, loginAttempts: attempts, auditLog, policy: new UpdateSelfPolicy(), clock: fixedClock(NOW) })
  return { result: await useCase.call({ actor: by, user: owner, pin, ip: "1.2.3.4" }), users, attempts, auditLog }
}

test("le bon code réussit et compte comme une connexion réussie, sur le compteur de la connexion", async () => {
  const { result, attempts, auditLog } = await verify("2468")
  expect(codeOf(result)).toBe("ok")
  expect(attempts.received("consecutiveFailures")).toEqual([{ contact: "0701020304", kind: Authenticate.KIND }])
  expect(attempts.received("record")).toEqual([{ contact: "0701020304", userId: 3, ip: "1.2.3.4", succeeded: true, kind: "pin", at: NOW }])
  expect(auditLog.called).toEqual([])
})

test("un autre compte est refusé, avant toute vérification", async () => {
  const { result, users, attempts } = await verify("2468", { by: actor("student", 4) })
  expect(codeOf(result)).toBe("forbidden")
  expect([...users.called, ...attempts.called]).toEqual([])
})

test("un code faux est invalide et compte comme une connexion ratée", async () => {
  const { result, attempts, auditLog } = await verify("1357")
  expect(refusal(result)).toEqual(["invalid", { current_pin: ["incorrect"] }])
  expect(attempts.received("record")).toMatchObject([{ succeeded: false, userId: 3 }])
  expect(auditLog.called).toEqual([])
})

test("le code faux qui atteint le seuil verrouille le compte et l'écrit au journal", async () => {
  const { result, attempts, auditLog } = await verify("1357", { attempts: fakeAttempts(4, later(NOW, -HOUR)) })
  expect(refusal(result)).toEqual(LOCKED)
  expect(outcomes(attempts)).toEqual([false])
  expect(auditLog.received("record")).toMatchObject([
    { action: "login.locked", subjectType: "User", subjectId: 3, metadata: { kind: "pin", failures: 5 } },
  ])
})

test.each([
  ["un code faux, 19 échecs il y a 2 heures", "1357", 19, 2 * HOUR],
  ["le bon code, 5 échecs il y a un an", "2468", 5, 365 * DAY],
  ["un code faux, 6 échecs il y a 16 minutes", "1357", 6, 16 * MINUTE],
  ["le bon code, 5 échecs il y a une minute", "2468", 5, MINUTE],
])("le verrou dure jusqu'à la récupération, sans vérifier le code ni auditer de nouveau : %s", async (_title, pin, count, ago) => {
  const { result, users, attempts, auditLog } = await verify(pin, { attempts: fakeAttempts(count, later(NOW, -ago)) })
  expect(refusal(result)).toEqual(LOCKED)
  expect(users.called).toEqual([])
  expect(outcomes(attempts)).toEqual([])
  expect(auditLog.called).toEqual([])
})
