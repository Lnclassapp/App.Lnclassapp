import { expect, test } from "vitest"
import { PinChangeInput } from "../../../src/identity/dtos/pin-change-input.ts"
import { UpdateSelfPolicy } from "../../../src/identity/policies/update-self-policy.ts"
import { ChangeOwnPin } from "../../../src/identity/use-cases/change-own-pin.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import {
  actions,
  actor,
  codeOf,
  digest,
  FakeTransaction,
  fakeAttempts,
  fakeAudit,
  fakeDevices,
  fakePush,
  fakeSessions,
  fakeUsers,
  granted,
  later,
  MINUTE,
  outcomes,
  refusal,
  session,
  user,
} from "../fakes.ts"

const NOW = new Date("2026-09-27T12:00:00Z")
const OWNER = user("teacher", 3, { contact: "0501020304" })

type Options = { attempts?: ReturnType<typeof fakeAttempts>; verifiedAt?: Date | null; by?: ReturnType<typeof actor> }
function setup({ attempts = fakeAttempts(), verifiedAt = null, by = actor("teacher", 3) }: Options = {}) {
  const ports = {
    users: fakeUsers([OWNER], { updatePin: async () => true }),
    sessions: fakeSessions(),
    pushSubscriptions: fakePush(3, [7, 42, null]),
    loginAttempts: attempts,
    auditLog: fakeAudit(),
    devices: fakeDevices(),
    transaction: new FakeTransaction(),
  }
  const useCase = new ChangeOwnPin({ ...ports, policy: new UpdateSelfPolicy(), digestKey: "key", clock: fixedClock(NOW) })
  const change = ({ currentPin = "2468", pin = "1357", pinConfirmation = pin }: ConstructorParameters<typeof PinChangeInput>[0] = {}) =>
    useCase.call({
      actor: by,
      user: OWNER,
      session: session({ id: 7, userId: 3, role: "teacher", secondFactorVerifiedAt: verifiedAt }),
      dto: new PinChangeInput({ currentPin, pin, pinConfirmation, ip: "1.2.3.4", userAgent: "Firefox" }),
    })
  const expectNothingWritten = () => {
    expect(ports.users.received("updatePin")).toEqual([])
    expect(ports.sessions.called).toEqual([])
    expect(ports.devices.called).toEqual([])
    expect(actions(ports.auditLog)).not.toContain("pin.changed")
  }
  return { ...ports, change, expectNothingWritten }
}

test("les appareils retenus du compte sont oubliés avec la nouvelle session, jamais sur un code faux", async () => {
  const { change, devices } = setup()
  expect(codeOf(await change({ currentPin: "0000" }))).toBe("invalid")
  expect(devices.called).toEqual([])
  granted(await change())
  expect(devices.received("revokeAllFor")).toEqual([{ userId: 3 }])
})

test("le nouveau code est écrit, une nouvelle session remplace toutes les autres, et l'audit n'a aucune donnée", async () => {
  const { change, users, sessions, auditLog, loginAttempts, transaction } = setup()
  const { token } = granted(await change())
  expect(users.received("updatePin")).toEqual([{ userId: 3, pin: "1357" }])
  expect(sessions.received("create")).toEqual([{ userId: 3, tokenDigest: digest(token), ip: "1.2.3.4", userAgent: "Firefox", at: NOW }])
  expect(sessions.received("markSecondFactorVerified")).toEqual([])
  expect(sessions.received("destroyAllExcept")).toEqual([{ userId: 3, keepId: 42 }])
  expect(auditLog.received("record")).toEqual([
    { action: "pin.changed", actorId: 3, subjectType: "User", subjectId: 3, ip: "1.2.3.4", at: NOW },
  ])
  expect(outcomes(loginAttempts)).toEqual([true])
  expect(transaction.calls).toBe(1)
})

test("l'abonnement push de la session suit la nouvelle, tous les autres du compte sont supprimés", async () => {
  const { change, pushSubscriptions } = setup()
  await change()
  expect(pushSubscriptions.received("reattachSession")).toEqual([{ fromSessionId: 7, toSessionId: 42 }])
  expect(pushSubscriptions.received("deleteForUserExceptSession")).toEqual([{ userId: 3, sessionId: 42 }])
  expect((await pushSubscriptions.forUser({ userId: 3 })).map((kept) => kept.sessionId)).toEqual([42])
})

test("un second facteur vérifié le reste sur la nouvelle session", async () => {
  const { change, sessions } = setup({ verifiedAt: later(NOW, -MINUTE) })
  await change()
  expect(sessions.received("markSecondFactorVerified")).toEqual([{ id: 42, at: NOW }])
})

test("un autre compte est refusé, avant de vérifier le code", async () => {
  const { change, users, expectNothingWritten } = setup({ by: actor("teacher", 4) })
  expect(codeOf(await change())).toBe("forbidden")
  expect(users.called).toEqual([])
  expectNothingWritten()
})

test("un code actuel faux est refusé, compte comme une connexion ratée et n'écrit rien", async () => {
  const { change, loginAttempts, expectNothingWritten } = setup()
  expect(refusal(await change({ currentPin: "9753" }))).toEqual(["invalid", { current_pin: ["incorrect"] }])
  expect(outcomes(loginAttempts)).toEqual([false])
  expectNothingWritten()
})

test("le code faux qui atteint le seuil verrouille le compte", async () => {
  const { change, expectNothingWritten } = setup({ attempts: fakeAttempts(4, later(NOW, -MINUTE)) })
  expect(refusal(await change({ currentPin: "9753" }))).toEqual(["locked", { retry_after: ["until_recovery"] }])
  expectNothingWritten()
})

test.each([
  ["une confirmation différente", { pinConfirmation: "1358" }, { pin_confirmation: ["confirmation"] }],
  ["un code de 5 chiffres", { pin: "12345" }, { pin: ["invalid"] }],
  ["un code avec une lettre", { pin: "12a4" }, { pin: ["invalid"] }],
  ["un code actuel vide", { currentPin: "" }, { current_pin: ["blank"] }],
  ["un code actuel trop court", { currentPin: "246" }, { current_pin: ["invalid"] }],
  ["un nouveau code vide", { pin: "" }, { pin: ["blank"] }],
])("%s est refusé sous son champ, sans vérifier le code ni compter d'essai", async (_title, fields, errors) => {
  const { change, users, loginAttempts, expectNothingWritten } = setup()
  expect(refusal(await change(fields))).toEqual(["invalid", errors])
  expect(users.called).toEqual([])
  expect(outcomes(loginAttempts)).toEqual([])
  expectNothingWritten()
})

test("le code actuel repris comme nouveau est refusé une fois vérifié, et rien n'est écrit", async () => {
  const { change, users, expectNothingWritten } = setup()
  expect(refusal(await change({ pin: "2468" }))).toEqual(["invalid", { pin: ["unchanged"] }])
  expect(users.received("authenticate")).toHaveLength(1)
  expectNothingWritten()
})
