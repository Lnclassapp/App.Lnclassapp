import { expect, test } from "vitest"
import { SecondFactorPolicy } from "../../../src/identity/policies/second-factor-policy.ts"
import type { SecondFactorRepositoryPort } from "../../../src/identity/ports/second-factor-repository-port.ts"
import { BeginSecondFactorEnrollment } from "../../../src/identity/use-cases/begin-second-factor-enrollment.ts"
import { fake, fakeUsers, granted, refusal, session, user } from "../fakes.ts"

async function begin(role = "team", secondFactorConfirmed = false) {
  const secondFactors = fake<SecondFactorRepositoryPort>({
    beginEnrollment: async ({ label }) => ({ secret: "SECRET", provisioningUri: `otpauth://totp/Lnclass:${label}` }),
  })
  const users = fakeUsers([user("team", 9, { teamRole: "admin", contact: "0701020304" })])
  const useCase = new BeginSecondFactorEnrollment({ users, secondFactors, policy: new SecondFactorPolicy() })
  return { result: await useCase.call({ session: session({ role, secondFactorConfirmed }) }), secondFactors }
}

test("rend le secret et l'adresse d'enrôlement, au nom du numéro", async () => {
  const { result, secondFactors } = await begin()
  expect(granted(result)).toEqual({ secret: "SECRET", provisioningUri: "otpauth://totp/Lnclass:0701020304" })
  expect(secondFactors.received("beginEnrollment")).toEqual([{ userId: 9, label: "0701020304" }])
})

test("un facteur déjà confirmé ou un compte hors de l'équipe est refusé", async () => {
  const [enrolled, teacher] = [await begin("team", true), await begin("teacher")]
  expect(refusal(enrolled.result)[1]).toEqual({ base: ["already_enrolled"] })
  expect(refusal(teacher.result)[0]).toBe("forbidden")
  expect([...enrolled.secondFactors.called, ...teacher.secondFactors.called]).toEqual([])
})
