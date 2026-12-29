import { databaseTransaction, db } from "@lnclass/db"
import { StudentRegistrationInput } from "@lnclass/domain/classroom/dtos/student-registration-input"
import { JoinPolicy } from "@lnclass/domain/classroom/policies/join-policy"
import { RegisterStudent } from "@lnclass/domain/classroom/use-cases/register-student"
import { systemClock } from "@lnclass/domain/shared/clock"
import { failure, type Result } from "@lnclass/domain/shared/result"
import { beforeAll, expect, it } from "vitest"
import { EventLogRepository } from "#server/infrastructure/analytics/repositories/event-log-repository.ts"
import { TaxonomyRepository } from "#server/infrastructure/catalog/repositories/taxonomy-repository.ts"
import { ClassroomRepository } from "#server/infrastructure/classroom/repositories/classroom-repository.ts"
import { InviteCodeRepository } from "#server/infrastructure/classroom/repositories/invite-code-repository.ts"
import { MembershipRepository } from "#server/infrastructure/classroom/repositories/membership-repository.ts"
import { SignupAttributionRepository } from "#server/infrastructure/classroom/repositories/signup-attribution-repository.ts"
import { RegistrationRepository } from "#server/infrastructure/identity/repositories/registration-repository.ts"
import { SessionRepository } from "#server/infrastructure/identity/repositories/session-repository.ts"
import { UserRepository } from "#server/infrastructure/identity/repositories/user-repository.ts"
import { SchoolRepository } from "#server/infrastructure/school/repositories/school-repository.ts"
import { testApp, visitor, withDatabase } from "../../../support/index.ts"
import { countSessions, fromIp } from "../identity/sign-in-support.ts"
import { enrolled, SIGNUP_ROUTES, signupSetup, userOf } from "./signup-support.ts"

// Sans transaction de test : chaque inscription a la sienne.
withDatabase()
testApp(SIGNUP_ROUTES)
let setup: Awaited<ReturnType<typeof signupSetup>>
beforeAll(async () => {
  setup = await signupSetup({ max_students: 2 })
})

const headcount = async (classroomId: number) =>
  (await db().selectFrom("classroom_students").select("id").where("classroom_id", "=", classroomId).where("left_at", "is", null).execute())
    .length

it("IL-05 : six inscriptions pour la dernière place, par la liste et par le lien : une seule entre, sans compte pour les autres", async () => {
  const { classroom, register } = setup
  await enrolled(classroom.id)
  const contacts = [1, 2, 3, 4, 5, 6].map((index) => `070102030${index}`)
  const replies = await Promise.all(
    contacts.map((contact, index) =>
      register({ contact, ...(index % 2 && { link_token: classroom.link_token }) }, visitor(), fromIp(`41.0.0.${index}`)),
    ),
  )
  expect(replies.map(({ status }) => status).sort()).toEqual([200, 403, 403, 403, 403, 403])
  for (const { json } of replies.filter(({ status }) => status === 403))
    expect(json.errors).toEqual({ base: ["Cette classe est complète."] })
  expect(await headcount(classroom.id)).toBe(2)
  expect(await db().selectFrom("users").select("id").where("contact", "in", contacts).execute()).toHaveLength(1)
})

it("IL-01 : une adhésion refusée après le compte ne laisse ni compte, ni adhésion, ni session", async () => {
  class RefusedMemberships extends MembershipRepository {
    override async addPrimary(): Promise<Result> {
      return failure("conflict", { base: ["write_failed"] })
    }
  }
  const { school, level } = setup
  const classroom = await setup.open("3e 9")
  const sessions = await countSessions()
  const dto = new StudentRegistrationInput({
    lastName: "KOUASSI",
    firstName: "Aya",
    gender: "female",
    contact: "0701020399",
    pin: "4821",
    pinConfirmation: "4821",
    schoolPublicId: school.public_id,
    levelSlug: level.slug,
    classroomPublicId: classroom.public_id,
  })
  const result = await new RegisterStudent({
    classrooms: new ClassroomRepository(),
    schools: new SchoolRepository(),
    taxonomy: new TaxonomyRepository(),
    registrations: new RegistrationRepository(),
    memberships: new RefusedMemberships(),
    sessions: new SessionRepository(),
    policy: new JoinPolicy(),
    transaction: databaseTransaction,
    digestKey: "k".repeat(32),
    clock: systemClock,
    attributions: new SignupAttributionRepository(),
    inviteCodes: new InviteCodeRepository(),
    eventLog: new EventLogRepository(),
    users: new UserRepository(),
  }).call({ actor: null, dto, ip: "1.2.3.4", userAgent: "Chrome" })
  expect(result).toMatchObject({ ok: false, code: "conflict" })
  expect([await userOf("0701020399"), await headcount(classroom.id), await countSessions()]).toEqual([undefined, 0, sessions])
})
