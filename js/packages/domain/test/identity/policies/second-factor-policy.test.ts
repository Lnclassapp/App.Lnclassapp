import { expect, test } from "vitest"
import { Actor } from "../../../src/identity/entities/actor.ts"
import { SessionState } from "../../../src/identity/entities/session-state.ts"
import { SecondFactorPolicy, type SecondFactorStep } from "../../../src/identity/policies/second-factor-policy.ts"

const NOW = new Date("2026-09-25T08:00:00Z")
const session = ({ role = "team", confirmed = false, verifiedAt = null as Date | null } = {}) =>
  new SessionState({
    id: 1,
    userId: 7,
    role,
    createdAt: NOW,
    lastSeenAt: NOW,
    secondFactorVerifiedAt: verifiedAt,
    secondFactorConfirmed: confirmed,
  })
const call = (current: SessionState | null, step: SecondFactorStep, actor: Actor | null = null) =>
  new SecondFactorPolicy().call({ actor, session: current, step })

test("un compte team non confirmé s'enrôle", () => {
  expect(call(session(), "enroll").ok).toBe(true)
  expect(call(session({ confirmed: true }), "enroll")).toMatchObject({ code: "forbidden", errors: { base: ["already_enrolled"] } })
})

test("un compte team confirmé vérifie une fois par session", () => {
  expect(call(session({ confirmed: true }), "verify").ok).toBe(true)
  expect(call(session(), "verify")).toMatchObject({ errors: { base: ["not_enrolled"] } })
  expect(call(session({ confirmed: true, verifiedAt: NOW }), "verify")).toMatchObject({ errors: { base: ["already_verified"] } })
})

test("refuse hors équipe, sans session ou pour la session d'un autre", () => {
  expect(call(session({ role: "teacher" }), "enroll")).toMatchObject({ code: "forbidden", errors: {} })
  expect(call(null, "verify")).toMatchObject({ code: "forbidden" })
  expect(call(session(), "enroll", new Actor({ userId: 8, role: "team" }))).toMatchObject({ code: "forbidden" })
  expect(call(session(), "enroll", new Actor({ userId: 7, role: "team" })).ok).toBe(true)
})

test("une étape inconnue lève une erreur", () => {
  expect(() => call(session(), "reset" as SecondFactorStep)).toThrow("étape inconnue")
})
