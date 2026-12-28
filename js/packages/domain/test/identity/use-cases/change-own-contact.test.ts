import { expect, test } from "vitest"
import { ContactChangeInput } from "../../../src/identity/dtos/contact-change-input.ts"
import { UpdateSelfPolicy } from "../../../src/identity/policies/update-self-policy.ts"
import { ChangeOwnContact } from "../../../src/identity/use-cases/change-own-contact.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { failure, success } from "../../../src/shared/result.ts"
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
  HOUR,
  later,
  outcomes,
  refusal,
  session,
  user,
} from "../fakes.ts"

const NOW = new Date("2026-09-27T12:00:00Z")
const OWNER = user("student", 3, { contact: "0101020304" })
const CURRENT = { id: 7, userId: 3, lastSeenAt: NOW }

function setup({ attempts = fakeAttempts(), current = session(CURRENT), by = actor("student", 3) } = {}) {
  const ports = {
    users: fakeUsers([OWNER], {
      updateContact: async ({ contact }) => (contact === "0500000001" ? failure("conflict", { contact: ["taken"] }) : success()),
    }),
    sessions: fakeSessions(),
    pushSubscriptions: fakePush(3, [7, 42, null]),
    loginAttempts: attempts,
    auditLog: fakeAudit(),
    devices: fakeDevices(),
    transaction: new FakeTransaction(),
  }
  const useCase = new ChangeOwnContact({ ...ports, policy: new UpdateSelfPolicy(), digestKey: "key", clock: fixedClock(NOW) })
  const change = (fields: ConstructorParameters<typeof ContactChangeInput>[0] = {}) =>
    useCase.call({
      actor: by,
      user: OWNER,
      session: current,
      dto: new ContactChangeInput({
        currentPin: "2468",
        contact: "07 11 22 33 44",
        contactConfirmation: "0711223344",
        ip: "1.2.3.4",
        userAgent: "Firefox",
        ...fields,
      }),
    })
  const expectNothingWritten = () => {
    expect(ports.sessions.called).toEqual([])
    expect(ports.devices.called).toEqual([])
    expect(actions(ports.auditLog).filter((action) => action !== "login.locked")).toEqual([])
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

test("le numéro change, une nouvelle session remplace toutes les autres, et le journal garde les numéros masqués", async () => {
  const { change, users, sessions, transaction, auditLog } = setup()
  const { token } = granted(await change())
  expect(users.received("updateContact")).toEqual([{ userId: 3, contact: "0711223344" }])
  expect(sessions.received("create")).toEqual([{ userId: 3, tokenDigest: digest(token), ip: "1.2.3.4", userAgent: "Firefox", at: NOW }])
  expect(sessions.received("destroyAllExcept")).toEqual([{ userId: 3, keepId: 42 }])
  expect(sessions.received("markSecondFactorVerified")).toEqual([])
  expect(transaction.calls).toBe(1)
  const metadata = { from: "********04", to: "********44" }
  expect(auditLog.received("record")).toEqual([
    { action: "contact.changed", actorId: 3, subjectType: "User", subjectId: 3, metadata, ip: "1.2.3.4", at: NOW },
  ])
  expect(JSON.stringify(auditLog.received("record"))).not.toContain("2468")
})

test("la réussite compte comme une connexion réussie, sur le compteur de la connexion", async () => {
  const { change, loginAttempts } = setup()
  await change()
  expect(loginAttempts.received("record")).toMatchObject([{ succeeded: true, contact: "0101020304" }])
})

test("une session d'équipe au second facteur vérifié le garde une fois renouvelée", async () => {
  const verified = session({ ...CURRENT, role: "team", secondFactorVerifiedAt: later(NOW, -HOUR), secondFactorConfirmed: true })
  const { change, sessions } = setup({ current: verified })
  granted(await change())
  expect(sessions.received("markSecondFactorVerified")).toEqual([{ id: 42, at: NOW }])
})

test("l'abonnement push de la session suit la nouvelle, tous les autres du compte sont supprimés", async () => {
  const { change, pushSubscriptions } = setup()
  await change()
  expect(pushSubscriptions.received("reattachSession")).toEqual([{ fromSessionId: 7, toSessionId: 42 }])
  expect(pushSubscriptions.received("deleteForUserExceptSession")).toEqual([{ userId: 3, sessionId: 42 }])
  expect((await pushSubscriptions.forUser({ userId: 3 })).map((kept) => kept.sessionId)).toEqual([42])
})

test("un autre compte est refusé, avant toute vérification", async () => {
  const { change, users, expectNothingWritten } = setup({ by: actor("student", 4) })
  expect(codeOf(await change())).toBe("forbidden")
  expect(users.called).toEqual([])
  expectNothingWritten()
})

test("un formulaire invalide est refusé avant le code secret, sans compter d'échec", async () => {
  const { change, users, loginAttempts, expectNothingWritten } = setup()
  expect(refusal(await change({ contactConfirmation: "0711223345" }))).toEqual(["invalid", { contact_confirmation: ["confirmation"] }])
  expect(users.called).toEqual([])
  expect(outcomes(loginAttempts)).toEqual([])
  expectNothingWritten()
})

test("le numéro actuel est refusé, sans vérifier le code secret", async () => {
  const { change, users, expectNothingWritten } = setup()
  const result = await change({ contact: "01 01 02 03 04", contactConfirmation: "0101020304" })
  expect(refusal(result)).toEqual(["invalid", { contact: ["unchanged"] }])
  expect(users.called).toEqual([])
  expectNothingWritten()
})

test("un code secret faux est refusé et compte comme une connexion ratée", async () => {
  const { change, users, loginAttempts, expectNothingWritten } = setup()
  expect(refusal(await change({ currentPin: "1357" }))).toEqual(["invalid", { current_pin: ["incorrect"] }])
  expect(outcomes(loginAttempts)).toEqual([false])
  expect(users.received("updateContact")).toEqual([])
  expectNothingWritten()
})

test("le code faux qui atteint le seuil verrouille le compte", async () => {
  const { change, auditLog, expectNothingWritten } = setup({ attempts: fakeAttempts(4, later(NOW, -HOUR)) })
  expect(refusal(await change({ currentPin: "1357" }))).toEqual(["locked", { retry_after: ["until_recovery"] }])
  expect(actions(auditLog)).toEqual(["login.locked"])
  expectNothingWritten()
})

test("le numéro d'un autre compte est un conflit, et rien n'est écrit", async () => {
  const { change, expectNothingWritten } = setup()
  const result = await change({ contact: "0500000001", contactConfirmation: "0500000001" })
  expect(refusal(result)).toEqual(["conflict", { contact: ["taken"] }])
  expectNothingWritten()
})
