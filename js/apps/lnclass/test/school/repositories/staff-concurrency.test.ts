import { databaseTransaction, db } from "@lnclass/db"
import { create } from "@lnclass/db/testing"
import { Actor } from "@lnclass/domain/identity/entities/actor"
import type { ProfilePhotoStorePort } from "@lnclass/domain/identity/ports/profile-photo-store-port"
import type { SecondFactorRepositoryPort } from "@lnclass/domain/identity/ports/second-factor-repository-port"
import { PurgeArchivedStaffPolicy } from "@lnclass/domain/school/policies/purge-archived-staff-policy"
import { RemoveSchoolStaffPolicy } from "@lnclass/domain/school/policies/remove-school-staff-policy"
import { ArchiveSchoolStaff } from "@lnclass/domain/school/use-cases/archive-school-staff"
import { PurgeArchivedStaff } from "@lnclass/domain/school/use-cases/purge-archived-staff"
import { fixedClock } from "@lnclass/domain/shared/clock"
import { expect, it } from "vitest"
import { UsageDataEraser } from "#server/infrastructure/analytics/repositories/usage-data-eraser.ts"
import { AuditLogRepository } from "#server/infrastructure/identity/repositories/audit-log-repository.ts"
import { InvitationRepository } from "#server/infrastructure/identity/repositories/invitation-repository.ts"
import { LoginAttemptRepository } from "#server/infrastructure/identity/repositories/login-attempt-repository.ts"
import { PinRecoveryRepository } from "#server/infrastructure/identity/repositories/pin-recovery-repository.ts"
import { SessionRepository } from "#server/infrastructure/identity/repositories/session-repository.ts"
import { UserRepository } from "#server/infrastructure/identity/repositories/user-repository.ts"
import { SchoolRepository } from "#server/infrastructure/school/repositories/school-repository.ts"
import { StaffRepository } from "#server/infrastructure/school/repositories/staff-repository.ts"
import {
  AT,
  after,
  DAY,
  meeting,
  person,
  type SchoolRow,
  schoolAdmin,
  secondWaitsForFirst,
  type UserRow,
  withDatabase,
} from "../../identity/repositories/support.ts"

// Sans transaction de test : chaque geste a la sienne.
const repository = new StaffRepository()
const row = (userId: number) => db().selectFrom("school_staffs").selectAll().where("user_id", "=", userId).executeTakeFirstOrThrow()
const active = async (school: SchoolRow, joinedVia: string) =>
  (
    await db()
      .selectFrom("school_staffs")
      .select("id")
      .where("school_id", "=", school.id)
      .where("joined_via", "=", joinedVia)
      .where("archived_at", "is", null)
      .execute()
  ).length

withDatabase()

it("ID-04 (ADR-0077) : six inscriptions par le code sur la troisième place : une seule passe", async () => {
  const school = await create("schools")
  for (let index = 0; index < 2; index++) await schoolAdmin({ school, joinedVia: "code" })
  const candidates: UserRow[] = []
  while (candidates.length < 6) candidates.push(await person("school_admin"))
  const results = await Promise.all(
    candidates.map(({ id }) => repository.attachByCode({ userId: id, schoolId: school.id, cap: 3, position: "deputy", at: AT })),
  )
  expect(results.sort()).toEqual(["attached", ...Array.from({ length: 5 }, () => "cap_reached")])
  expect(await active(school, "code")).toBe(3)
})

it("Kofi retire Aya pendant qu'Aya retire Kofi : un seul retrait passe, l'établissement garde une direction", async () => {
  const school = await create("schools")
  const joinedAt = after(-10 * DAY)
  const [kofi, aya] = [await schoolAdmin({ school, joinedAt }), await schoolAdmin({ school, joinedAt })]
  // La policy a passé pour les deux quand les deux retraits entrent dans leur transaction.
  const together = meeting(2)
  const useCase = new ArchiveSchoolStaff({
    staff: repository,
    schools: new SchoolRepository(),
    users: new UserRepository(),
    sessions: new SessionRepository(),
    auditLog: new AuditLogRepository(),
    policy: new RemoveSchoolStaffPolicy(),
    transaction: { ...databaseTransaction, call: async (block) => together().then(() => databaseTransaction.call(block)) },
    clock: fixedClock(AT),
  })
  const remove = (actor: UserRow, target: UserRow) =>
    useCase.call({
      actor: new Actor({ userId: actor.id, role: "school_admin", schoolId: school.id, staffPosition: "deputy" }),
      targetPublicId: target.public_id,
    })
  const results = await Promise.all([remove(kofi, aya), remove(aya, kofi)])
  expect(results.filter((result) => result.ok)).toHaveLength(1)
  expect(await active(school, "invitation")).toBe(1)
})

it("cinq restaurations simultanées d'un compte : une seule « restored »", async () => {
  const aya = await schoolAdmin({ archivedAt: after(-DAY) })
  const results = await Promise.all(Array.from({ length: 5 }, () => repository.restore({ userId: aya.id, cap: 3 })))
  expect(results.sort()).toEqual(["not_archived", "not_archived", "not_archived", "not_archived", "restored"])
})

it("deux places prises, deux arrivées par le code restaurées ensemble : une passe, le plafond tient", async () => {
  const school = await create("schools")
  for (let index = 0; index < 2; index++) await schoolAdmin({ school, joinedVia: "code" })
  const archived: UserRow[] = []
  while (archived.length < 2) archived.push(await schoolAdmin({ school, joinedVia: "code", archivedAt: after(-DAY) }))
  const results = await Promise.all(archived.map(({ id }) => repository.restore({ userId: id, cap: 3 })))
  expect(results.sort()).toEqual(["cap_reached", "restored"])
  expect(await active(school, "code")).toBe(3)
})

const unreached = async (): Promise<never> => {
  throw new Error("le compte restauré ne doit pas être effacé")
}
const photos: ProfilePhotoStorePort = { attach: unreached, isAttached: unreached, remove: unreached, read: unreached }
const secondFactors: SecondFactorRepositoryPort = {
  stateFor: unreached,
  beginEnrollment: unreached,
  verifyCode: unreached,
  confirm: unreached,
  consumeBackupCode: unreached,
  reset: unreached,
}

it("une restauration validée d'abord sort le compte de la purge à 30 jours", async () => {
  const aya = await schoolAdmin({ first_name: "Aya", archivedAt: after(-31 * DAY) })
  const useCase = new PurgeArchivedStaff({
    staffs: repository,
    users: new UserRepository(),
    sessions: new SessionRepository(),
    photos,
    loginAttempts: new LoginAttemptRepository(),
    invitations: new InvitationRepository(),
    secondFactors,
    pinRecoveries: new PinRecoveryRepository(),
    usageData: new UsageDataEraser(),
    auditLog: new AuditLogRepository(),
    transaction: databaseTransaction,
    policy: new PurgeArchivedStaffPolicy(),
    clock: fixedClock(AT),
  })
  const purged = await secondWaitsForFirst(
    async () => expect(await repository.restore({ userId: aya.id, cap: 3 })).toBe("restored"),
    () => useCase.call({ at: after(-30 * DAY) }),
  )
  expect(purged).toMatchObject({ ok: true, value: { deleted: 0, failed: [] } })
  expect((await db().selectFrom("users").selectAll().where("id", "=", aya.id).executeTakeFirst())?.first_name).toBe("Aya")
  expect((await row(aya.id)).archived_at).toBeNull()
})

it("la troisième place se décide sous le verrou de l'établissement : la seconde arrivée attend, puis est refusée", async () => {
  const school = await create("schools")
  for (let index = 0; index < 2; index++) await schoolAdmin({ school, joinedVia: "code" })
  const [first, second] = [await person("school_admin"), await person("school_admin")]
  const arrive = ({ id }: UserRow) => repository.attachByCode({ userId: id, schoolId: school.id, cap: 3, position: "deputy", at: AT })
  expect(
    await secondWaitsForFirst(
      () => arrive(first),
      () => arrive(second),
    ),
  ).toBe("cap_reached")
})
