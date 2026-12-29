import { expect, test } from "vitest"
import { SecondFactorCodeInput } from "../../../src/identity/dtos/second-factor-code-input.ts"
import { SecondFactorPolicy } from "../../../src/identity/policies/second-factor-policy.ts"
import type { SecondFactorRepositoryPort } from "../../../src/identity/ports/second-factor-repository-port.ts"
import { ConfirmSecondFactorEnrollment } from "../../../src/identity/use-cases/confirm-second-factor-enrollment.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { actions, codeOf, digest, errorKeys, FakeTransaction, fake, fakeAudit, fakeSessions, granted, refusal, session } from "../fakes.ts"

const NOW = new Date("2026-09-25T12:00:00Z")

/** anyCode : un dépôt qui accepterait n'importe quel code. */
async function confirm(code: string, secondFactorConfirmed = false, anyCode = false) {
  const secondFactors = fake<SecondFactorRepositoryPort>({
    verifyCode: async (input) => (anyCode || input.code === "123456" ? 42 : null),
    confirm: async () => true,
  })
  const ports = { secondFactors, sessions: fakeSessions(), auditLog: fakeAudit(), transaction: new FakeTransaction() }
  const useCase = new ConfirmSecondFactorEnrollment({
    ...ports,
    policy: new SecondFactorPolicy(),
    digestKey: "key",
    clock: fixedClock(NOW),
  })
  const current = session({ role: "team", secondFactorConfirmed })
  return { ...ports, result: await useCase.call({ session: current, dto: new SecondFactorCodeInput({ code }) }) }
}

test("un code juste confirme le facteur, vérifie la session et rend une seule fois dix codes de secours en clair", async () => {
  const { result, secondFactors, sessions, auditLog, transaction } = await confirm("123 456")
  const codes = granted(result)
  expect(codes).toHaveLength(10)
  expect(secondFactors.received("confirm")).toEqual([{ userId: 9, backupCodeDigests: codes.map((code) => digest(code)), at: NOW }])
  expect(sessions.received("markSecondFactorVerified")).toEqual([{ id: 5, at: NOW }])
  expect(actions(auditLog)).toEqual(["totp.enrolled"])
  expect(transaction.calls).toBe(1)
})

test("un code faux, mal formé ou de secours est invalide", async () => {
  for (const code of ["654321", "abcDEF2345"]) {
    const { result, secondFactors } = await confirm(code)
    expect(refusal(result)).toEqual(["invalid", { code: ["invalid"] }])
    expect(secondFactors.received("confirm")).toEqual([])
  }
  expect(errorKeys((await confirm("")).result)).toEqual(["code"])
})

test("un code de secours ne confirme jamais l'inscription : il n'arrive même pas au dépôt", async () => {
  const { result, secondFactors, sessions } = await confirm("abcDEF2345", false, true)
  expect(refusal(result)).toEqual(["invalid", { code: ["invalid"] }])
  expect([secondFactors.received("verifyCode"), secondFactors.received("confirm")]).toEqual([[], []])
  expect(sessions.received("markSecondFactorVerified")).toEqual([])
})

test("un facteur déjà confirmé est refusé", async () => {
  expect(codeOf((await confirm("123456", true)).result)).toBe("forbidden")
})
