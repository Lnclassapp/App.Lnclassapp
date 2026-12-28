import { expect, test } from "vitest"
import { StudentEntryInput } from "../../../src/identity/dtos/student-entry-input.ts"
import { Authenticate } from "../../../src/identity/use-cases/authenticate.ts"
import { EnterByNumber } from "../../../src/identity/use-cases/enter-by-number.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import {
  codeOf,
  errorKeys,
  fakeAttempts,
  fakeAudit,
  fakeSessions,
  fakeUsers,
  granted,
  later,
  MINUTE,
  outcomes,
  refusal,
  user,
} from "../fakes.ts"

const NOW = new Date("2026-11-20T09:00:00Z")
const STUDENT = user("student", 1, { contact: "0701020304" })
const TEACHER = user("teacher", 2, { contact: "0501020304" })

type Entry = { contact: string; pin?: string; client?: string }
async function enter(entry: Entry, { creates = true, attempts = fakeAttempts() } = {}) {
  const [users, sessions] = [fakeUsers([STUDENT, TEACHER]), fakeSessions()]
  const deps = { users, loginAttempts: attempts, sessions, auditLog: fakeAudit(), digestKey: "k".repeat(32), clock: fixedClock(NOW) }
  const dto = new StudentEntryInput({ ip: "1.2.3.4", userAgent: "test", ...entry })
  return { result: await new EnterByNumber(deps).call({ dto, creates }), users, sessions, attempts }
}

test("CA-2 : un numéro inscrit et son code ouvrent une session", async () => {
  const { result, sessions } = await enter({ contact: "07 01 02 03 04", pin: "2468" })
  const { outcome, user: signedIn, token } = granted(result)
  expect(outcome).toBe("signed_in")
  expect(signedIn).toBe(STUDENT)
  expect(token).toMatch(/.{43}/)
  expect(sessions.received("create")).toMatchObject([{ userId: 1 }])
})

test("CA-3 : un enseignant inscrit est connecté par l'entrée élève", async () => {
  const { result } = await enter({ contact: "0501020304", pin: "2468" })
  expect(granted(result)).toMatchObject({ outcome: "signed_in", user: { role: "teacher" } })
})

test("CA-4 : un code faux sur un numéro inscrit dit « code incorrect » et compte l'échec", async () => {
  const { result, sessions, attempts } = await enter({ contact: "0701020304", pin: "1111" })
  expect(refusal(result)).toEqual(["invalid", { pin: ["wrong_pin"] }])
  expect(sessions.called).toEqual([])
  expect(outcomes(attempts)).toEqual([false])
})

test("un numéro verrouillé reste verrouillé", async () => {
  const { result } = await enter({ contact: "0701020304", pin: "2468" }, { attempts: fakeAttempts(5, later(NOW, -MINUTE)) })
  expect(codeOf(result)).toBe("locked")
})

// Le numéro seul dit s'il a un compte ; un numéro inconnu confirme son entrée avec un code tapé une seule fois.
test.each<[string, Entry, boolean, string]>([
  ["CA-1 : un numéro seul, inscrit, se dit connu", { contact: "0701020304" }, true, "known"],
  ["CA-2 : un numéro seul, inconnu, se dit nouveau", { contact: "0101020304" }, true, "new_number"],
  ["CA-9 : un numéro inconnu et son code confirment l'entrée", { contact: "0101020304", pin: "1357" }, true, "confirmed"],
  [
    "sans création (la connexion), un numéro inconnu et un code restent un numéro nouveau",
    { contact: "0101020304", pin: "1357" },
    false,
    "new_number",
  ],
])("%s, sans rien écrire ni rien rendre du compte", async (_title, entry, creates, outcome) => {
  const { result, sessions, attempts } = await enter(entry, { creates })
  expect(granted(result)).toEqual({ outcome, contact: entry.contact, user: null, token: null })
  expect(outcomes(attempts)).toEqual([])
  expect(sessions.called).toEqual([])
})

// Décision du porteur (2026-11-20) : exactement 4 chiffres.
test.each(["123", "12345", "12a4", ""])("un code secret « %s », sans exactement 4 chiffres, est refusé sans rien chercher", async (pin) => {
  const { result, users, attempts } = await enter({ contact: "0101020304", pin })
  expect(refusal(result)).toEqual(["invalid", { pin: [pin === "" ? "blank" : "invalid"] }])
  expect([...users.called, ...attempts.called]).toEqual([])
})

test("CA-10 : un numéro inscrit l'emporte sur une création : jamais de second compte", async () => {
  const { result } = await enter({ contact: "0701020304", pin: "2468" }, { creates: true })
  expect(granted(result).outcome).toBe("signed_in")
})

test("un numéro hors format ou un code mal formé ne cherche rien", async () => {
  expect(errorKeys((await enter({ contact: "0901020304", pin: "1357" })).result)).toEqual(["contact"])
  expect(refusal((await enter({ contact: "", pin: "1357" })).result)[1]).toEqual({ contact: ["blank"] })
  expect(errorKeys((await enter({ contact: "0101020304", pin: "13" })).result)).toEqual(["pin"])
})

test("la coque Android d'un autre rôle refuse comme à la connexion", async () => {
  const { result } = await enter({ contact: "0501020304", pin: "2468", client: "android_student" })
  expect(refusal(result)).toMatchObject(["conflict", { base: [Authenticate.WRONG_APP] }])
})
