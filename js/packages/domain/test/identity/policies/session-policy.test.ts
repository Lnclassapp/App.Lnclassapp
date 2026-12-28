import { expect, test } from "vitest"
import { Actor } from "../../../src/identity/entities/actor.ts"
import { SessionState } from "../../../src/identity/entities/session-state.ts"
import { SessionPolicy } from "../../../src/identity/policies/session-policy.ts"

const NOW = new Date("2026-09-25T08:00:00Z")
const session = ({ role = "team", verifiedAt = null as Date | null } = {}) =>
  new SessionState({
    id: 1,
    userId: 7,
    role,
    createdAt: NOW,
    lastSeenAt: NOW,
    secondFactorVerifiedAt: verifiedAt,
    secondFactorConfirmed: true,
  })
const call = (actor: Actor | null, current: SessionState | null) => new SessionPolicy().call({ actor, session: current })

test("le porteur du jeton agit sur sa session", () => {
  expect(call(null, session()).ok).toBe(true)
  expect(call(new Actor({ userId: 7, role: "team" }), session()).ok).toBe(true)
})

test("refuse une session absente ou celle d'un autre", () => {
  expect(call(null, null)).toMatchObject({ code: "forbidden" })
  expect(call(new Actor({ userId: 8, role: "team" }), session())).toMatchObject({ code: "forbidden" })
})

test("l'état de session dit s'il est vérifié et s'il est d'équipe", () => {
  expect(session()).toMatchObject({ isVerified: false, isTeam: true, currentSchoolId: null })
  expect(session({ verifiedAt: NOW }).isVerified).toBe(true)
  expect(session({ role: "student" }).isTeam).toBe(false)
})
