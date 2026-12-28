import { expect, test } from "vitest"
import { CredentialsInput } from "../../../src/identity/dtos/credentials-input.ts"
import { Authenticate } from "../../../src/identity/use-cases/authenticate.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import {
  actions,
  codeOf,
  DAY,
  digest,
  errorKeys,
  fakeAttempts,
  fakeAudit,
  fakeSessions,
  fakeUsers,
  granted,
  HOUR,
  later,
  MINUTE,
  outcomes,
  refusal,
  user,
} from "../fakes.ts"

const NOW = new Date("2026-09-25T12:00:00Z")
const account = (role = "student") => user(role, 1, { contact: "0701020304", teamRole: role === "team" ? "admin" : null })
const ROLES = ["student", "teacher", "school_admin", "team"]

async function authenticate({
  who = account(),
  attempts = fakeAttempts(),
  client,
  contact = "07 01 02 03 04",
  pin = "2468",
}: Options = {}) {
  const [sessions, audit] = [fakeSessions(), fakeAudit()]
  const dto = new CredentialsInput({ contact, pin, ip: "1.2.3.4", userAgent: "UA", ...(client ? { client } : {}) })
  const deps = { users: fakeUsers([who]), loginAttempts: attempts, sessions, auditLog: audit, digestKey: "key", clock: fixedClock(NOW) }
  return { result: await new Authenticate(deps).call({ dto }), attempts, sessions, audit }
}
type Options = {
  who?: ReturnType<typeof account>
  attempts?: ReturnType<typeof fakeAttempts>
  client?: string
  contact?: string
  pin?: string
}

test("ouvre une session et rend le compte avec le jeton en clair", async () => {
  const who = account()
  const { result, sessions, attempts } = await authenticate({ who })
  const { user: signedIn, token } = granted(result)
  expect(signedIn).toBe(who)
  expect(sessions.received("create")).toEqual([{ userId: 1, tokenDigest: digest(token), ip: "1.2.3.4", userAgent: "UA", at: NOW }])
  expect(attempts.received("record")).toEqual([{ contact: "0701020304", userId: 1, ip: "1.2.3.4", succeeded: true, kind: "pin", at: NOW }])
})

test.each(["+225 07 01 02 03 04", "002250701020304"])("le préfixe de %s mène au même compte", async (contact) => {
  expect(codeOf((await authenticate({ contact })).result)).toBe("ok")
})

test("une saisie mal formée est invalide et n'écrit rien", async () => {
  const { result, attempts } = await authenticate({ pin: "12" })
  expect(codeOf(result)).toBe("invalid")
  expect(errorKeys(result)).toContain("pin")
  expect(attempts.called).toEqual([])
})

test("un code faux et un numéro inconnu ont le même message", async () => {
  for (const { result, attempts, sessions, audit } of [
    await authenticate({ pin: "1357" }),
    await authenticate({ contact: "0501020304" }),
  ]) {
    expect(refusal(result)).toEqual(["invalid", { base: ["invalid_credentials"] }])
    expect(outcomes(attempts)).toEqual([false])
    expect(sessions.called).toEqual([])
    expect(audit.called).toEqual([])
  }
})

test("le cinquième échec écrit le verrouillage au journal", async () => {
  const { audit } = await authenticate({ pin: "1357", attempts: fakeAttempts(4, later(NOW, -HOUR)) })
  expect(audit.received("record")).toMatchObject([{ action: "login.locked", subjectId: 1, metadata: { kind: "pin", failures: 5 } }])
})

test("le verrouillage d'un numéro inconnu s'écrit sans sujet", async () => {
  const { audit } = await authenticate({ contact: "0501020304", attempts: fakeAttempts(4, later(NOW, -2 * HOUR)) })
  expect(audit.received("record")).toMatchObject([{ action: "login.locked", subjectId: null }])
})

test("après 5 échecs, même le bon code est verrouillé, sans être vérifié", async () => {
  const { result, attempts } = await authenticate({ attempts: fakeAttempts(5, later(NOW, -MINUTE)) })
  expect(refusal(result)).toEqual(["locked", { retry_after: ["until_recovery"] }])
  expect(outcomes(attempts)).toEqual([])
})

test.each([
  [10, NOW],
  [5, later(NOW, -365 * DAY)],
])("le verrouillage dure jusqu'à la récupération : %i échecs, le dernier le %s", async (count, lastFailedAt) => {
  const { result } = await authenticate({ attempts: fakeAttempts(count, lastFailedAt) })
  expect(refusal(result)[1]).toEqual({ retry_after: ["until_recovery"] })
})

test("4 échecs ne verrouillent pas, même juste après le dernier", async () => {
  expect(codeOf((await authenticate({ attempts: fakeAttempts(4, NOW) })).result)).toBe("ok")
})

// ADR-0084 §4.5, ADR-0086 §4.5 : dans une coque Android, le rôle n'est jugé qu'après un code juste ; le refus nomme l'application.
test.each([
  ["android_student", "teacher", "android_teacher"],
  ["android_student", "school_admin", "web"],
  ["android_student", "team", "web"],
  ["android_teacher", "student", "android_student"],
  ["android_teacher", "school_admin", "web"],
  ["android_teacher", "team", "web"],
])("CA-3, CA-T3 : dans la coque %s, un compte %s au code juste est envoyé vers %s, sans session", async (client, role, app) => {
  const { result, attempts, sessions } = await authenticate({ client, who: account(role) })
  expect(refusal(result)).toEqual(["conflict", { base: ["wrong_app"], app: [app] }])
  expect(outcomes(attempts)).toEqual([true])
  expect(sessions.called).toEqual([])
})

test.each(["android_student", "android_teacher", "web"].flatMap((client) => ROLES.map((role) => [client, role] as const)))(
  "CA-3, CA-T3 : dans %s, un code faux a exactement le même refus pour un compte %s",
  async (client, role) => {
    const { result, attempts, sessions } = await authenticate({ client, who: account(role), pin: "1357" })
    expect(refusal(result)).toEqual(["invalid", Authenticate.INVALID])
    expect(outcomes(attempts)).toEqual([false])
    expect(sessions.called).toEqual([])
  },
)

test.each([
  ["CA-4", "android_student", "student"],
  ["CA-T4", "android_teacher", "teacher"],
])("%s : dans %s, un compte %s au code juste ouvre une session", async (_case, client, role) => {
  const who = account(role)
  const { result, sessions } = await authenticate({ client, who })
  expect(granted(result).user).toBe(who)
  expect(sessions.received("create")).toMatchObject([{ userId: 1 }])
})

test.each(ROLES)("sur le site, nommé ou par défaut, un compte %s se connecte", async (role) => {
  expect(codeOf((await authenticate({ who: account(role) })).result)).toBe("ok")
  expect(codeOf((await authenticate({ who: account(role), client: "web" })).result)).toBe("ok")
})

test("une application inconnue est invalide et n'écrit rien", async () => {
  const { result, attempts, audit } = await authenticate({ client: "ios" })
  expect(codeOf(result)).toBe("invalid")
  expect(errorKeys(result)).toContain("client")
  expect(attempts.called).toEqual([])
  expect(actions(audit)).toEqual([])
})
