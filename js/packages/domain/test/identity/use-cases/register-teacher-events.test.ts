import { expect, test } from "vitest"
import type { TeacherRegistrationFields } from "../../../src/identity/dtos/teacher-registration-input.ts"
import { codeOf, FakeEventLog, registerTeacher } from "../fakes.ts"

const NOW = new Date("2026-10-07T12:00:00Z")
const VISITOR = "3f2b8c1e-9d4a-4f6b-8a1c-2e5d7b9a0c11"
const ORIGIN = { source: "facebook", campaign: null, visitorId: VISITOR, seenAt: new Date("2026-09-27T00:00:00Z") }

const register = (eventLog: FakeEventLog, fields: TeacherRegistrationFields = {}, origin: typeof ORIGIN | null = ORIGIN) =>
  registerTeacher({ at: NOW, fields, origin, eventLog })

test("signup_completed porte la source du premier contact et la voie", async () => {
  const log = new FakeEventLog()
  expect(codeOf((await register(log)).result)).toBe("ok")
  expect(log.events).toMatchObject([
    {
      name: "signup_completed",
      dedupKey: "user:41",
      userId: 41,
      role: "teacher",
      schoolId: 31,
      visitorId: VISITOR,
      properties: { source: "facebook", campaign: null, flow: "standard" },
    },
  ])
})

test("l'origine est copiée sur le compte, « direct » sans cookie", async () => {
  const [known, unknown] = [await register(new FakeEventLog()), await register(new FakeEventLog(), {}, null)]
  expect(known.users.received("recordOrigin")).toEqual([{ userId: 41, ...ORIGIN }])
  expect(unknown.users.received("recordOrigin")).toMatchObject([{ source: "direct" }])
})

test("le lien d'un collègue écrit aussi referral_signup", async () => {
  const log = new FakeEventLog()
  await register(log, { inviteToken: "0a1b2c3d4e5f" })
  expect(log.named("referral_signup")).toMatchObject([
    { dedupKey: "referral:41", properties: { source: "facebook", inviter_role: "teacher" } },
  ])
})

test("un journal qui échoue ne fait jamais échouer l'inscription", async () => {
  const log = new FakeEventLog()
  log.failNext = true
  expect(codeOf((await register(log)).result)).toBe("ok")
  expect(log.failNext).toBe(false)
})

test("une inscription refusée n'écrit aucun fait", async () => {
  const log = new FakeEventLog()
  const { result, users } = await register(log, { materialSlug: "inconnue" })
  expect(codeOf(result)).toBe("invalid")
  expect(log.events).toEqual([])
  expect(users.called).toEqual([])
})
