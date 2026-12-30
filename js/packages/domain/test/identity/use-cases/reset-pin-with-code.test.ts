import { expect, test } from "vitest"
import { PinResetInput } from "../../../src/identity/dtos/pin-reset-input.ts"
import { PinRecoveryCode } from "../../../src/identity/entities/pin-recovery-code.ts"
import type { PinRecoveryRepositoryPort } from "../../../src/identity/ports/pin-recovery-repository-port.ts"
import { ResetPinWithCode } from "../../../src/identity/use-cases/reset-pin-with-code.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import {
  actions,
  codeOf,
  digest,
  FakeEventLog,
  FakeTransaction,
  fake,
  fakeAttempts,
  fakeAudit,
  fakeDevices,
  fakePush,
  fakeSessions,
  fakeUsers,
  granted,
  later,
  MINUTE,
  refusal,
  user,
} from "../fakes.ts"

const NOW = new Date("2026-09-25T12:00:00Z")
type CodeState = { expiresAt?: Date; failedAttempts?: number; revokedAt?: Date | null }

function setup(state: CodeState | null = {}, { consumable = true } = {}) {
  const codeIn = (current: CodeState) =>
    new PinRecoveryCode({ id: 3, userId: 1, codeDigest: digest("12345678"), expiresAt: later(NOW, 10 * MINUTE), ...current })
  let current = state
  let failures = 0
  const ports = {
    users: fakeUsers([user("student", 1, { contact: "0701020304" })], { updatePin: async () => true }),
    pinRecoveries: fake<PinRecoveryRepositoryPort>({
      activeFor: async () => (current ? codeIn(current) : null),
      // Révoque au 5e échec, comme le dépôt.
      recordFailure: async ({ at }) => {
        failures += 1
        current = { ...current, failedAttempts: failures, revokedAt: failures >= PinRecoveryCode.MAX_FAILED_ATTEMPTS ? at : null }
        return failures
      },
      consume: async () => consumable,
    }),
    sessions: fakeSessions(),
    pushSubscriptions: fakePush(),
    loginAttempts: fakeAttempts(),
    auditLog: fakeAudit(),
    transaction: new FakeTransaction(),
    devices: fakeDevices(),
    eventLog: new FakeEventLog(),
  }
  const reset = ({ code = "12345678", contact = "0701020304", pin = "1357", pinConfirmation = pin }: Fields = {}) =>
    new ResetPinWithCode({ ...ports, digestKey: "key", clock: fixedClock(NOW) }).call({
      dto: new PinResetInput({ contact, code, pin, pinConfirmation, ip: "1.2.3.4" }),
    })
  return { ...ports, reset }
}
type Fields = { code?: string; contact?: string; pin?: string; pinConfirmation?: string }

// ADR-0154 §4.2 : canal seul, ni le code, ni le numéro, ni le nouveau code secret.
test("EV-1 : un code juste écrit pin_reset_completed pour le compte, une fois par jour, sans code ni numéro", async () => {
  const { reset, eventLog } = setup()
  granted(await reset())
  expect(eventLog.events).toMatchObject([
    {
      name: "pin_reset_completed",
      userId: 1,
      role: "student",
      dedupKey: "pinok:1:2026-09-25",
      properties: { channel: "recovery_code" },
    },
  ])
  expect(JSON.stringify(eventLog.events)).not.toMatch(/12345678|0701020304/)
})

test.each<[string, CodeState, Fields]>([
  ["un code faux", {}, { code: "00000000" }],
  ["un numéro inconnu", {}, { contact: "0501020304" }],
  ["un code périmé", { expiresAt: later(NOW, -MINUTE) }, {}],
])("EV-2 : %s n'écrit aucun fait", async (_title, state, fields) => {
  const { reset, eventLog } = setup(state)
  expect(codeOf(await reset(fields))).not.toBe("ok")
  expect(eventLog.events).toEqual([])
})

test("EV-2 : un journal qui échoue n'arrête pas la réinitialisation", async () => {
  const { reset, eventLog } = setup()
  eventLog.failNext = true
  expect(codeOf(await reset())).toBe("ok")
})

test("un code juste change le code secret, se consomme, ferme toutes les sessions et lève le verrou, en une transaction", async () => {
  const world = setup()
  granted(await world.reset({ code: "1234 5678" }))
  expect(world.users.received("updatePin")).toEqual([{ userId: 1, pin: "1357" }])
  expect(world.pinRecoveries.received("consume")).toEqual([{ id: 3, at: NOW }])
  expect(world.sessions.received("destroyAllFor")).toEqual([{ userId: 1 }])
  expect(world.pushSubscriptions.received("deleteForUser")).toEqual([{ userId: 1 }])
  expect(world.devices.received("revokeAllFor")).toEqual([{ userId: 1 }])
  expect(world.loginAttempts.received("clearFailures")).toEqual([{ contact: "0701020304" }])
  expect(actions(world.auditLog)).toEqual(["pin.reset"])
  expect(world.transaction.calls).toBe(1)
})

test("un code juste consommé entre-temps par une autre demande est refusé comme un code faux, et rien n'est écrit", async () => {
  const world = setup({}, { consumable: false })
  expect(refusal(await world.reset())).toEqual(["invalid", { base: ["invalid_recovery"] }])
  expect(world.users.received("updatePin")).toEqual([])
  expect(world.sessions.received("destroyAllFor")).toEqual([])
  expect(actions(world.auditLog)).toEqual([])
  expect(world.eventLog.events).toEqual([])
})

test("un code faux n'oublie aucun appareil et ne supprime aucun abonnement push", async () => {
  const { reset, devices, pushSubscriptions } = setup()
  expect(codeOf(await reset({ code: "87654321" }))).toBe("invalid")
  expect([...devices.called, ...pushSubscriptions.called]).toEqual([])
})

test.each<[string, CodeState | null, Fields, number]>([
  ["numéro inconnu", {}, { contact: "0501020304" }, 0],
  ["aucun code", null, {}, 0],
  ["code révoqué", { revokedAt: NOW }, {}, 0],
  ["code faux", {}, { code: "87654321" }, 1],
])("%s : le même refus ; seul le code faux compte un échec", async (_title, state, fields, failures) => {
  const { reset, users, pinRecoveries } = setup(state)
  expect(refusal(await reset(fields))).toEqual(["invalid", { base: ["invalid_recovery"] }])
  expect(pinRecoveries.received("recordFailure")).toHaveLength(failures)
  expect(users.received("updatePin")).toEqual([])
})

test("un code périmé est expiré", async () => {
  expect(codeOf(await setup({ expiresAt: NOW }).reset())).toBe("expired")
})

test("5 échecs révoquent le code : le bon est ensuite refusé", async () => {
  const { reset, users } = setup()
  for (let attempt = 0; attempt < 5; attempt++) await reset({ code: "87654321" })
  expect(codeOf(await reset())).toBe("invalid")
  expect(users.received("updatePin")).toEqual([])
})

test("une saisie mal formée est invalide sous ses champs et n'ouvre aucune transaction", async () => {
  const { reset, transaction } = setup()
  expect(refusal(await reset({ pinConfirmation: "2468" }))).toEqual(["invalid", { pin_confirmation: ["confirmation"] }])
  expect(transaction.calls).toBe(0)
})
