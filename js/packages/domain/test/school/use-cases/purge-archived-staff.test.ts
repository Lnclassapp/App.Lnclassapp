import { expect, test } from "vitest"
import type { UsageDataEraserPort } from "../../../src/analytics/ports/usage-data-eraser-port.ts"
import type { Actor } from "../../../src/identity/entities/actor.ts"
import type { AuditLogPort } from "../../../src/identity/ports/audit-log-port.ts"
import type { InvitationRepositoryPort } from "../../../src/identity/ports/invitation-repository-port.ts"
import type { LoginAttemptRepositoryPort } from "../../../src/identity/ports/login-attempt-repository-port.ts"
import type { PinRecoveryRepositoryPort } from "../../../src/identity/ports/pin-recovery-repository-port.ts"
import type { ProfilePhotoStorePort } from "../../../src/identity/ports/profile-photo-store-port.ts"
import type { SecondFactorRepositoryPort } from "../../../src/identity/ports/second-factor-repository-port.ts"
import type { SessionRepositoryPort } from "../../../src/identity/ports/session-repository-port.ts"
import type { UserRepositoryPort } from "../../../src/identity/ports/user-repository-port.ts"
import type { Staff } from "../../../src/school/entities/staff.ts"
import { PurgeArchivedStaffPolicy } from "../../../src/school/policies/purge-archived-staff-policy.ts"
import type { StaffRepositoryPort } from "../../../src/school/ports/staff-repository-port.ts"
import { PurgeArchivedStaff } from "../../../src/school/use-cases/purge-archived-staff.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { success } from "../../../src/shared/result.ts"
import { daysBefore, FakeTransaction, secondsAfter, staff, stub, team, user } from "../fakes.ts"

const NOW = new Date("2026-10-04T04:00:00Z")
const AT = daysBefore(NOW, 30)
const contactOf = (userId: number): string => `07${String(userId).padStart(8, "0")}`
const archived = (userId: number, seconds: number): Staff =>
  staff({ userId, schoolId: 9, archivedAt: secondsAfter(AT, seconds), archivedById: 5 })

class StorageDown extends Error {}
/** missing : le compte d'un membre archivé qui n'existe plus. */
type Options = { actor?: Actor; failingPhoto?: number; restored?: number[]; missing?: number }

/** Chaque faux écrit dans un même journal : l'ordre des effacements se lit d'un bloc. */
async function purge(staffs: Staff[], { actor, failingPhoto, restored = [], missing }: Options = {}) {
  const journal: unknown[][] = []
  const askedAt: Date[] = []
  const isDue = (row: Staff, before: Date): boolean => row.archivedAt !== null && row.archivedAt < before
  const erase =
    (name: string, count = 1) =>
    async (input: { userId: number; contact?: string | null }) => {
      journal.push(input.contact === undefined ? [name, input.userId] : [name, input.userId, input.contact])
      return count
    }
  const transaction = new FakeTransaction()
  const useCase = new PurgeArchivedStaff({
    staffs: stub<StaffRepositoryPort>({
      claimForPurge: async ({ userId, before }) =>
        !restored.includes(userId) && staffs.some((row) => row.userId === userId && isDue(row, before)),
      async archivedBefore({ at }) {
        askedAt.push(at)
        return staffs.filter((row) => isDue(row, at))
      },
      async delete({ userId }) {
        journal.push(["staff_deleted", userId])
      },
    }),
    users: stub<UserRepositoryPort>({
      find: async ({ id }) => (id === missing ? null : user({ id, role: "school_admin", contact: contactOf(id) })),
      async anonymize(input) {
        journal.push(["anonymized", input])
        return true
      },
    }),
    photos: stub<ProfilePhotoStorePort>({
      async remove({ userId }) {
        if (userId === failingPhoto) throw new StorageDown("stockage indisponible")
        journal.push(["photo_removed", userId])
        return true
      },
    }),
    loginAttempts: stub<LoginAttemptRepositoryPort>({ destroyAllFor: erase("login_attempts_erased") }),
    invitations: stub<InvitationRepositoryPort>({ destroyAllFor: erase("invitations_erased") }),
    sessions: stub<SessionRepositoryPort>({ destroyAllFor: erase("sessions_closed") }),
    secondFactors: stub<SecondFactorRepositoryPort>({
      async reset({ userId }) {
        journal.push(["second_factor_reset", userId])
        return true
      },
    }),
    pinRecoveries: stub<PinRecoveryRepositoryPort>({ destroyAllFor: erase("pin_recoveries_erased") }),
    usageData: stub<UsageDataEraserPort>({
      async eraseFor({ userId }) {
        journal.push(["usage_data_erased", userId])
        return true
      },
    }),
    auditLog: stub<AuditLogPort>({
      async record(entry) {
        journal.push(["audit", entry])
        return true
      },
    }),
    transaction,
    policy: new PurgeArchivedStaffPolicy(),
    clock: fixedClock(NOW),
  })
  return { result: await useCase.call({ at: AT, ...(actor && { actor }) }), journal, askedAt, transaction }
}

const erasureOf = (userId: number): unknown[][] => [
  ["photo_removed", userId],
  ["login_attempts_erased", userId, contactOf(userId)],
  ["invitations_erased", userId, contactOf(userId)],
  ["anonymized", { userId, firstName: "Compte", lastName: "supprimé", at: NOW }],
  ["sessions_closed", userId],
  ["second_factor_reset", userId],
  ["pin_recoveries_erased", userId],
  ["usage_data_erased", userId],
  ["staff_deleted", userId],
  ["audit", { action: "school_staff.deleted", actorId: null, at: NOW, subjectType: "User", subjectId: userId, metadata: { school_id: 9 } }],
]

test("efface chaque compte échu dans l'ordre d'AnonymizeUser, une transaction par compte", async () => {
  const { result, journal, askedAt, transaction } = await purge([archived(11, -60), archived(12, -86_400), archived(13, 86_400)])
  expect(result).toEqual(success({ deleted: 2, failed: [] }))
  expect(askedAt).toEqual([AT])
  expect(transaction.calls).toBe(2)
  expect(journal).toEqual([...erasureOf(11), ...erasureOf(12)])
})

test.each([
  ["un compte en échec est rendu dans failed", { failingPhoto: 11 }, [{ userId: 11, error: "StorageDown" }]],
  ["un compte introuvable est rendu dans failed", { missing: 11 }, [{ userId: 11, error: "Error" }]],
  ["un compte restauré entre la liste et son tour est sauté, sans échec", { restored: [11] }, []],
])("%s ; les suivants sont supprimés", async (_title, options, failed) => {
  const { result, journal } = await purge([archived(11, -60), archived(12, -120)], options)
  expect(result).toEqual(success({ deleted: 1, failed }))
  expect(journal).toEqual(erasureOf(12))
})

test("sans compte échu, rien n'est écrit et le nombre est zéro", async () => {
  const { result, journal, transaction } = await purge([archived(13, 60)])
  expect(result).toEqual(success({ deleted: 0, failed: [] }))
  expect(journal).toEqual([])
  expect(transaction.calls).toBe(0)
})

test("une personne connectée, même de l'équipe, ne lance pas la suppression", async () => {
  const { result, journal, askedAt } = await purge([archived(11, -60)], { actor: team() })
  expect(result).toMatchObject({ ok: false, code: "forbidden" })
  expect([askedAt, journal]).toEqual([[], []])
})
