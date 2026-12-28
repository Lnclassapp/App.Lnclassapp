import { expect, test } from "vitest"
import type { CredentialsInput } from "../../../src/identity/dtos/credentials-input.ts"
import { Authenticate } from "../../../src/identity/use-cases/authenticate.ts"
import { AuthenticateOnKnownDevice } from "../../../src/identity/use-cases/authenticate-on-known-device.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { failure } from "../../../src/shared/result.ts"
import { digest, fakeDevices, refusal } from "../fakes.ts"

const NOW = new Date("2026-12-02T09:00:00Z")

async function enter({ contact, token = "tok", publicId = "pid" }: { contact: string | null; token?: string | null; publicId?: string }) {
  const tried: CredentialsInput[] = []
  const authenticate = {
    call: async ({ dto }: { dto: CredentialsInput }) => {
      tried.push(dto)
      return failure("invalid", { base: ["code du compte"] })
    },
  }
  const devices = fakeDevices({ contactFor: async () => contact })
  const useCase = new AuthenticateOnKnownDevice({ devices, authenticate, digestKey: "key", clock: fixedClock(NOW) })
  const result = await useCase.call({ token, publicId, pin: "2468", ip: "10.0.0.1", userAgent: "UA", client: "android_student" })
  return { result, tried, devices }
}

test("s'identifie avec le numéro du compte, le code et le contexte de la requête", async () => {
  const { result, tried, devices } = await enter({ contact: "0584212385" })
  expect(devices.received("contactFor")).toEqual([{ tokenDigest: digest("tok"), publicId: "pid", at: NOW }])
  expect(tried).toMatchObject([{ contact: "0584212385", pin: "2468", ip: "10.0.0.1", userAgent: "UA", client: "android_student" }])
  expect(refusal(result)[1]).toEqual({ base: ["code du compte"] })
})

test.each([
  ["un compte d'un autre appareil", { contact: null, publicId: "foreign" }],
  ["une requête sans jeton", { contact: "0584212385", token: null }],
])("%s répond comme un code faux et n'identifie personne", async (_title, options) => {
  const { result, tried } = await enter(options)
  expect(refusal(result)).toEqual(["invalid", Authenticate.INVALID])
  expect(tried).toEqual([])
})
