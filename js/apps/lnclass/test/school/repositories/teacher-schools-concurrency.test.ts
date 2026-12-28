import { databaseTransaction, db, transaction } from "@lnclass/db"
import { create } from "@lnclass/db/testing"
import { Actor } from "@lnclass/domain/identity/entities/actor"
import { SchoolJoinInput } from "@lnclass/domain/school/dtos/school-join-input"
import { JoinSchoolWithCodePolicy } from "@lnclass/domain/school/policies/join-school-with-code-policy"
import { LeaveSchoolPolicy } from "@lnclass/domain/school/policies/leave-school-policy"
import { ManageSchoolTeachersPolicy } from "@lnclass/domain/school/policies/manage-school-teachers-policy"
import { DetachTeacher } from "@lnclass/domain/school/use-cases/detach-teacher"
import { JoinSchoolWithCode } from "@lnclass/domain/school/use-cases/join-school-with-code"
import { LeaveSchool } from "@lnclass/domain/school/use-cases/leave-school"
import { ReinstateTeacher } from "@lnclass/domain/school/use-cases/reinstate-teacher"
import { fixedClock } from "@lnclass/domain/shared/clock"
import { expect, it } from "vitest"
import { AssignmentRepository } from "#server/infrastructure/classroom/repositories/assignment-repository.ts"
import { TeachingRepository } from "#server/infrastructure/classroom/repositories/teaching-repository.ts"
import { AuditLogRepository } from "#server/infrastructure/identity/repositories/audit-log-repository.ts"
import { InviteLinkRepository } from "#server/infrastructure/identity/repositories/invite-link-repository.ts"
import { SessionRepository } from "#server/infrastructure/identity/repositories/session-repository.ts"
import { TeacherMaterialRepository } from "#server/infrastructure/identity/repositories/teacher-material-repository.ts"
import { UserRepository } from "#server/infrastructure/identity/repositories/user-repository.ts"
import { DrenaRepository } from "#server/infrastructure/school/repositories/drena-repository.ts"
import { JoinRequestRepository } from "#server/infrastructure/school/repositories/join-request-repository.ts"
import { SchoolRepository } from "#server/infrastructure/school/repositories/school-repository.ts"
import { TeacherDepartureRepository } from "#server/infrastructure/school/repositories/teacher-departure-repository.ts"
import {
  AT,
  addTeacherSchool,
  after,
  DAY,
  meeting,
  pause,
  type SchoolRow,
  schoolAdmin,
  secondWaitsForFirst,
  teacher,
  type UserRow,
  withDatabase,
} from "../../identity/repositories/support.ts"

// Sans transaction de test : chaque geste a la sienne.
const schools = new SchoolRepository()
const users = new UserRepository()

/** Deux gestes dont la policy a déjà passé entrent ensemble dans leur transaction. */
function twoGestures(user: UserRow, admin?: UserRow) {
  const together = meeting(2)
  const deps = {
    schools,
    users,
    drenas: new DrenaRepository(),
    teachings: new TeachingRepository(),
    assignments: new AssignmentRepository(),
    departures: new TeacherDepartureRepository(),
    joinRequests: new JoinRequestRepository(),
    inviteLinks: new InviteLinkRepository(),
    sessions: new SessionRepository(),
    teacherMaterials: new TeacherMaterialRepository(),
    auditLog: new AuditLogRepository(),
    transaction: {
      ...databaseTransaction,
      call: async <T>(block: () => Promise<T>) => together().then(() => databaseTransaction.call(block)),
    },
    clock: fixedClock(AT),
  }
  const head = (school: SchoolRow) =>
    new Actor({ userId: admin?.id ?? 0, role: "school_admin", schoolId: school.id, staffPosition: "head" })
  const withdrawal = (school: SchoolRow) => ({ actor: head(school), schoolId: school.id, teacherPublicId: user.public_id })
  return {
    leave: async (school: SchoolRow) =>
      new LeaveSchool({ ...deps, policy: new LeaveSchoolPolicy() }).call({
        actor: await users.actorFor({ userId: user.id }),
        schoolPublicId: school.public_id,
      }),
    join: async (school: SchoolRow) => {
      const drena = await db().selectFrom("drenas").select("public_id").where("id", "=", school.drena_id).executeTakeFirstOrThrow()
      return new JoinSchoolWithCode({ ...deps, policy: new JoinSchoolWithCodePolicy() }).call({
        actor: await users.actorFor({ userId: user.id }),
        dto: new SchoolJoinInput({ drenaPublicId: drena.public_id, schoolPublicId: school.public_id }),
      })
    },
    detach: (school: SchoolRow) => new DetachTeacher({ ...deps, policy: new ManageSchoolTeachersPolicy() }).call(withdrawal(school)),
    reinstate: (school: SchoolRow) => new ReinstateTeacher({ ...deps, policy: new ManageSchoolTeachersPolicy() }).call(withdrawal(school)),
  }
}
const rows = async (user: UserRow) =>
  (
    await db()
      .selectFrom("teacher_schools")
      .select(["school_id", "primary"])
      .where("teacher_id", "=", user.id)
      .orderBy("school_id")
      .execute()
  ).map((row) => [row.school_id, row.primary])
/** Un enseignant de A (principal) et de B. */
const twoSchools = async () => {
  const [a, b] = [await create("schools"), await create("schools")]
  const user = await teacher({ school: a })
  await addTeacherSchool(user, b, { at: after(DAY) })
  return { a, b, user }
}

withDatabase()

it("ME-04 (ADR-0094) : cinq « Rejoindre » d'un enseignant à deux établissements : un seul rattaché", async () => {
  const { user } = await twoSchools()
  const targets: SchoolRow[] = []
  while (targets.length < 5) targets.push(await create("schools"))
  const results = await Promise.all(
    targets.map((school) => schools.attachTeacherWithinCap({ teacherId: user.id, schoolId: school.id, cap: 3, at: AT })),
  )
  expect(results.filter((result) => result.ok)).toHaveLength(1)
  expect(await rows(user)).toHaveLength(3)
})

it("B2 (ADR-0063) : douze demandes simultanées pour une école : cinq exactement sont en attente", async () => {
  const [repository, school] = [new JoinRequestRepository(), await create("schools")]
  const askers: UserRow[] = []
  while (askers.length < 12) askers.push(await teacher({ school: null }))
  const results = await Promise.all(
    askers.map(({ id }) =>
      transaction(async () => {
        const result = await repository.create({ teacherId: id, schoolId: school.id, at: AT, maxPending: 5 })
        await pause(50)
        return result
      }),
    ),
  )
  expect(results.filter((result) => !result.ok)).toHaveLength(7)
  expect(await db().selectFrom("school_join_requests").select("id").where("school_id", "=", school.id).execute()).toHaveLength(5)
})

it("deux « Quitter » simultanés d'un enseignant à deux établissements : un passe, l'autre est refusé, un principal reste", async () => {
  const { a, b, user } = await twoSchools()
  const { leave } = twoGestures(user)
  const results = await Promise.all([leave(a), leave(b)])
  expect(results.filter((result) => result.ok)).toHaveLength(1)
  expect(results.find((result) => !result.ok)).toMatchObject({ code: "forbidden", errors: { base: ["last_school"] } })
  expect((await rows(user)).map(([, primary]) => primary)).toEqual([true])
})

it("il quitte B pendant que la direction de A, son principal, le retire : l'établissement qui reste est principal", async () => {
  const { a, b, user } = await twoSchools()
  const c = await create("schools")
  await addTeacherSchool(user, c, { at: after(2 * DAY) })
  const { leave, detach } = twoGestures(user, await schoolAdmin({ school: a }))
  const results = await Promise.all([leave(b), detach(a)])
  expect(results).toMatchObject([{ ok: true }, { ok: true }])
  expect(await rows(user)).toEqual([[c.id, true]])
})

it("promotePrimary rend null quand la plus ancienne ligne disparaît avant d'être marquée", async () => {
  const user = await teacher({ school: null })
  await addTeacherSchool(user, await create("schools"))
  const remove = () => db().deleteFrom("teacher_schools").where("teacher_id", "=", user.id).execute()
  expect(await secondWaitsForFirst(remove, () => schools.promotePrimary({ teacherId: user.id }))).toBeNull()
  expect(await rows(user)).toEqual([])
})

it("deux « Rejoindre » simultanés d'un enseignant sans établissement : aucune erreur, un seul principal", async () => {
  const user = await teacher({ school: null })
  const { join } = twoGestures(user)
  const results = await Promise.all([join(await create("schools")), join(await create("schools"))])
  const passed = results.filter((result) => result.ok)
  expect(results.filter((result) => !result.ok && result.code !== "conflict")).toEqual([])
  expect(passed.length).toBeGreaterThan(0)
  const written = await rows(user)
  expect(written).toHaveLength(passed.length)
  expect(written.filter(([, primary]) => primary)).toHaveLength(1)
})

it("une réintégration et un « Rejoindre » en même temps : aucune erreur, un seul principal", async () => {
  const [a, b] = [await create("schools"), await create("schools")]
  const [user, admin] = [await teacher({ school: null }), await schoolAdmin({ school: a })]
  await create("teacher_school_departures", { teacher_id: user.id, school_id: a.id, detached_by_id: admin.id, detached_at: after(-DAY) })
  const { reinstate, join } = twoGestures(user, admin)
  expect(await Promise.all([reinstate(a), join(b)])).toMatchObject([{ ok: true }, { ok: true }])
  const written = await rows(user)
  expect(written.map(([id]) => id)).toEqual([a.id, b.id])
  expect(written.filter(([, primary]) => primary)).toHaveLength(1)
})

it("lockTeacher verrouille le compte : le dernier « Rejoindre » permis attend, puis est refusé", async () => {
  const { user } = await twoSchools()
  const [c, d] = [await create("schools"), await create("schools")]
  const attach = (school: SchoolRow) => schools.attachTeacherWithinCap({ teacherId: user.id, schoolId: school.id, cap: 3, at: AT })
  expect(
    await secondWaitsForFirst(
      () => attach(c),
      () => attach(d),
    ),
  ).toMatchObject({ code: "conflict", errors: { base: ["schools_limit"] } })
  await secondWaitsForFirst(
    () => schools.lockTeacher({ teacherId: user.id }),
    () => transaction(() => schools.lockTeacher({ teacherId: user.id })),
  )
})

it("la dernière demande permise se décide sous le verrou de l'école : la seconde attend, puis est refusée", async () => {
  const [repository, school] = [new JoinRequestRepository(), await create("schools")]
  const [first, second] = [await teacher({ school: null }), await teacher({ school: null })]
  const ask = ({ id }: UserRow) => repository.create({ teacherId: id, schoolId: school.id, at: AT, maxPending: 1 })
  const refused = await secondWaitsForFirst(
    () => ask(first),
    () => transaction(() => ask(second)),
  )
  expect(refused).toMatchObject({ code: "invalid", errors: { base: ["too_many_pending"] } })
})
