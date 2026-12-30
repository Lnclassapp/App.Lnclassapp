import { expect, test } from "vitest"
import { SessionPolicy } from "../../../src/identity/policies/session-policy.ts"
import { SignOut } from "../../../src/identity/use-cases/sign-out.ts"
import { codeOf, fakePush, fakeSessions, session } from "../fakes.ts"

async function signOut(token: string | null) {
  const [sessions, pushSubscriptions] = [fakeSessions(session()), fakePush()]
  const useCase = new SignOut({ sessions, pushSubscriptions, policy: new SessionPolicy(), digestKey: "key" })
  return { result: await useCase.call({ token }), sessions, pushSubscriptions }
}

test("détruit la session du jeton, et ses abonnements push avec elle", async () => {
  const { result, sessions, pushSubscriptions } = await signOut("token")
  expect(codeOf(result)).toBe("ok")
  expect(sessions.received("destroy")).toEqual([{ id: 5 }])
  expect(pushSubscriptions.received("deleteForSessions")).toEqual([{ sessionIds: [5] }])
})

test.each(["autre", null])("est idempotent : le jeton %s réussit sans rien détruire", async (token) => {
  const { result, sessions, pushSubscriptions } = await signOut(token)
  expect(codeOf(result)).toBe("ok")
  expect(sessions.received("destroy")).toEqual([])
  expect(pushSubscriptions.called).toEqual([])
})
