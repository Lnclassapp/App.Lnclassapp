import { expect, test } from "vitest"
import { SecondFactorCodeInput } from "../../../src/identity/dtos/second-factor-code-input.ts"
import { SecondFactorPolicy } from "../../../src/identity/policies/second-factor-policy.ts"
import type { SecondFactorRepositoryPort } from "../../../src/identity/ports/second-factor-repository-port.ts"
import { VerifySecondFactor } from "../../../src/identity/use-cases/verify-second-factor.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import {
  actions,
  codeOf,
  digest,
  fake,
  fakeAttempts,
  fakeAudit,
  fakeSessions,
  fakeUsers,
  later,
  MINUTE,
  outcomes,
  refusal,
  session,
  user,
} from "../fakes.ts"

const NOW = new Date("2026-09-25T12:00:00Z")

/** Comme le dépôt : un pas du TOTP et un code de secours ne servent qu'une fois. */
function usableOnce() {
  const [backupDigests, usedSteps] = [new Set([digest("abcDEF2345")]), new Set<number>()]
  return fake<SecondFactorRepositoryPort>({
    verifyCode: async ({ code }) => {
      if (code !== "123456" || usedSteps.has(42)) return null
      usedSteps.add(42)
      return 42
    },
    consumeBackupCode: async ({ codeDigest }) => backupDigests.delete(codeDigest),
  })
}

type Options = { failures?: number; verifiedAt?: Date | null; secondFactors?: ReturnType<typeof usableOnce> }
async function verify(code: string, { failures = 0, verifiedAt = null, secondFactors = usableOnce() }: Options = {}) {
  const ports = {
    users: fakeUsers([user("team", 9, { teamRole: "admin", contact: "0701020304" })]),
    secondFactors,
    sessions: fakeSessions(),
    loginAttempts: fakeAttempts(failures, later(NOW, -MINUTE)),
    auditLog: fakeAudit(),
  }
  const useCase = new VerifySecondFactor({ ...ports, policy: new SecondFactorPolicy(), digestKey: "key", clock: fixedClock(NOW) })
  const current = session({ role: "team", secondFactorVerifiedAt: verifiedAt, secondFactorConfirmed: true })
  return { ...ports, result: await useCase.call({ session: current, dto: new SecondFactorCodeInput({ code }), ip: "1.2.3.4" }) }
}

test("un code TOTP juste vérifie la session", async () => {
  const { result, sessions, loginAttempts, auditLog } = await verify("123456")
  expect(codeOf(result)).toBe("ok")
  expect(sessions.received("markSecondFactorVerified")).toEqual([{ id: 5, at: NOW }])
  expect(loginAttempts.received("record")).toMatchObject([{ contact: "0701020304", succeeded: true, kind: "second_factor" }])
  expect(auditLog.called).toEqual([])
})

test("un code TOTP rejoué est refusé", async () => {
  const secondFactors = usableOnce()
  await verify("123456", { secondFactors })
  const { result, sessions } = await verify("123456", { secondFactors })
  expect(codeOf(result)).toBe("invalid")
  expect(sessions.called).toEqual([])
})

test("un code de secours passe une fois et s'écrit au journal", async () => {
  const secondFactors = usableOnce()
  const { result, auditLog } = await verify("abcDEF2345", { secondFactors })
  expect(codeOf(result)).toBe("ok")
  expect(actions(auditLog)).toEqual(["backup_code.used"])
  expect(codeOf((await verify("abcDEF2345", { secondFactors })).result)).toBe("invalid")
})

test.each(["654321", "zzzDEF2345"])("le code faux %s est invalide et compte un échec", async (code) => {
  const { result, sessions, loginAttempts } = await verify(code)
  expect(refusal(result)[1]).toEqual({ code: ["invalid"] })
  expect(sessions.called).toEqual([])
  expect(outcomes(loginAttempts)).toEqual([false])
})

test("l'échec qui atteint le seuil s'écrit au journal", async () => {
  const { auditLog } = await verify("654321", { failures: 4 })
  expect(auditLog.received("record")).toMatchObject([{ action: "login.locked", metadata: { kind: "second_factor", failures: 5 } }])
})

test("après 5 échecs, le code n'est plus vérifié", async () => {
  const { result, secondFactors, loginAttempts } = await verify("123456", { failures: 5 })
  expect(refusal(result)).toEqual(["locked", { retry_after: ["until_recovery"] }])
  expect(secondFactors.called).toEqual([])
  expect(outcomes(loginAttempts)).toEqual([])
})

test("un code mal formé est invalide, et une session déjà vérifiée est refusée", async () => {
  expect(codeOf((await verify("12")).result)).toBe("invalid")
  expect(refusal((await verify("123456", { verifiedAt: NOW })).result)[1]).toEqual({ base: ["already_verified"] })
})
