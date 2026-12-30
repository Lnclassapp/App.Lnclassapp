import { expect, test } from "vitest"
import type { SessionState, SessionStateFields } from "../../../src/identity/entities/session-state.ts"
import { SessionPolicy } from "../../../src/identity/policies/session-policy.ts"
import { ResolveSession } from "../../../src/identity/use-cases/resolve-session.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { actor, codeOf, DAY, fakeSessions, fakeUsers, granted, HOUR, later, MINUTE, session } from "../fakes.ts"

const NOW = new Date("2026-09-25T12:00:00Z")
const current = (fields: Partial<SessionStateFields> = {}) =>
  session({ createdAt: later(NOW, -DAY), lastSeenAt: later(NOW, -MINUTE), secondFactorConfirmed: true, ...fields })

async function resolve(state: SessionState | null, token: string | null = "token") {
  const sessions = fakeSessions(state)
  const users = fakeUsers([], { actorFor: async ({ userId }) => actor("team", userId, { teamRole: "admin" }) })
  const useCase = new ResolveSession({ sessions, users, policy: new SessionPolicy(), digestKey: "key", clock: fixedClock(NOW) })
  return { result: await useCase.call({ token }), sessions, users }
}

test.each([
  ["sans jeton", current(), null],
  ["avec un jeton inconnu", current(), "autre"],
  ["sans session", null, "token"],
])("%s, la règle de session refuse", async (_title, state, token) => {
  expect(codeOf((await resolve(state, token)).result)).toBe("forbidden")
})

test("une session inactive depuis 30 jours est détruite et expirée", async () => {
  const { result, sessions } = await resolve(current({ lastSeenAt: later(NOW, -30 * DAY) }))
  expect(codeOf(result)).toBe("expired")
  expect(sessions.received("destroy")).toEqual([{ id: 5 }])
})

test("une session d'équipe de 12 heures est expirée", async () => {
  const opened = later(NOW, -12 * HOUR)
  const { result } = await resolve(current({ role: "team", createdAt: opened, secondFactorVerifiedAt: opened }))
  expect(codeOf(result)).toBe("expired")
})

test("une session récente n'est pas réécrite", async () => {
  const { result, sessions } = await resolve(current())
  const resolved = granted(result)
  expect(sessions.received("touch")).toEqual([])
  expect(resolved.actor?.userId).toBe(9)
  expect(resolved.session.id).toBe(5)
})

// ADR-0094 §4.2 : le dépôt vérifie l'établissement courant que la session lui donne.
test.each([42, null])("l'acteur est construit avec l'établissement courant de la session : %s", async (currentSchoolId) => {
  const { result, users } = await resolve(current({ role: "teacher", currentSchoolId }))
  expect(codeOf(result)).toBe("ok")
  expect(users.received("actorFor")).toEqual([{ userId: 9, currentSchoolId }])
})

test("après 5 minutes, la dernière visite est réécrite", async () => {
  const { sessions } = await resolve(current({ lastSeenAt: later(NOW, -5 * MINUTE) }))
  expect(sessions.received("touch")).toEqual([{ id: 5, at: NOW }])
})

test("un compte d'équipe sans second facteur vérifié n'a pas d'acteur ; vérifié, il l'a", async () => {
  const team = { role: "team", createdAt: later(NOW, -HOUR) }
  const unverified = granted((await resolve(current(team))).result)
  expect(unverified.actor).toBeNull()
  expect(unverified.session.userId).toBe(9)
  const verified = granted((await resolve(current({ ...team, secondFactorVerifiedAt: later(NOW, -HOUR) }))).result)
  expect(verified.actor?.isTeam).toBe(true)
})
