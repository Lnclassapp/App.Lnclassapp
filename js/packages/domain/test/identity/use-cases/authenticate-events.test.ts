import { expect, test } from "vitest"
import { CredentialsInput } from "../../../src/identity/dtos/credentials-input.ts"
import { Authenticate } from "../../../src/identity/use-cases/authenticate.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { codeOf, FakeEventLog, fakeAttempts, fakeAudit, fakeSessions, fakeUsers, user } from "../fakes.ts"

const NOW = new Date("2026-12-02T12:00:00Z")

const authenticate = (eventLog: FakeEventLog | null, { pin = "2468", client = "web" } = {}) =>
  new Authenticate({
    users: fakeUsers([user("student", 1, { contact: "0701020304" })]),
    loginAttempts: fakeAttempts(),
    sessions: fakeSessions(),
    auditLog: fakeAudit(),
    digestKey: "key",
    clock: fixedClock(NOW),
    eventLog,
  }).call({ dto: new CredentialsInput({ contact: "0701020304", pin, ip: "1.2.3.4", userAgent: "UA", client }) })

test("une connexion réussie écrit un login_succeeded et aucun active_day", async () => {
  const log = new FakeEventLog()
  expect(codeOf(await authenticate(log))).toBe("ok")
  expect(log.events).toMatchObject([{ name: "login_succeeded", userId: 1, role: "student", properties: { kind: "pin" }, occurredAt: NOW }])
})

test.each([
  ["un code faux", { pin: "0000" }, "invalid"],
  ["la coque d'un autre rôle", { client: "android_teacher" }, "conflict"],
])("%s n'écrit rien", async (_title, options, code) => {
  const log = new FakeEventLog()
  expect(codeOf(await authenticate(log, options))).toBe(code)
  expect(log.events).toEqual([])
})

test("une panne du journal ne casse pas la connexion", async () => {
  const log = new FakeEventLog()
  log.failNext = true
  expect(codeOf(await authenticate(log))).toBe("ok")
  expect(log.failNext).toBe(false)
})

test("sans journal injecté, la connexion réussit", async () => {
  expect(codeOf(await authenticate(null))).toBe("ok")
})
