import { expect, test } from "vitest"
import type { Actor } from "../../../src/identity/entities/actor.ts"
import type { SessionRepositoryPort } from "../../../src/identity/ports/session-repository-port.ts"
import type { UserRepositoryPort } from "../../../src/identity/ports/user-repository-port.ts"
import { RemoveSchoolStaffPolicy } from "../../../src/school/policies/remove-school-staff-policy.ts"
import type { SchoolRepositoryPort } from "../../../src/school/ports/school-repository-port.ts"
import type { StaffRepositoryPort } from "../../../src/school/ports/staff-repository-port.ts"
import { ArchiveSchoolStaff } from "../../../src/school/use-cases/archive-school-staff.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { daysBefore, direction, FakeAuditLog, FakeTransaction, school, staff, stub, team, user } from "../fakes.ts"

const NOW = new Date("2026-10-04T09:00:00Z")
const KOFI = direction({ userId: 1 })
const AYA = direction({ userId: 2 })
const arrived = (days: number): Date => daysBefore(NOW, days)

/**
 * lostRace : un autre onglet a archivé la cible en premier. actorRemoved : l'auteur est retiré entre l'autorisation et le
 * verrou de l'établissement (revue de sécurité, constat 3).
 */
function setup({ schoolStatus = "active", lostRace = false, actorRemoved = false } = {}) {
  const rows = new Map(
    [
      staff({ userId: 1, joinedAt: arrived(10) }),
      staff({ userId: 2, userPublicId: "aya", joinedAt: arrived(actorRemoved ? 10 : 2) }),
      staff({ userId: 3, userPublicId: "zadi", schoolId: 32, joinedAt: arrived(10) }),
      staff({ userId: 4, userPublicId: "gone", joinedAt: arrived(10), archivedAt: arrived(1), archivedById: 99 }),
    ].map((row) => [row.userId, row]),
  )
  let sessions = [2, 2, 1, 3]
  let actorReads = 0
  const staffs = stub<StaffRepositoryPort>({
    async findByUserId({ userId }) {
      const row = rows.get(userId) ?? null
      actorReads += 1
      return row && actorRemoved && actorReads > 1 ? staff({ ...row, archivedAt: NOW, archivedById: 2 }) : row
    },
    findByPublicId: async ({ publicId }) => [...rows.values()].find((row) => row.userPublicId === publicId) ?? null,
    async archive({ userId, byId, at }) {
      const row = rows.get(userId)
      if (lostRace || !row || row.isArchived) return false
      rows.set(userId, staff({ ...row, archivedAt: at, archivedById: byId }))
      return true
    },
  })
  const auditLog = new FakeAuditLog()
  const transaction = new FakeTransaction()
  const names = [user({ id: 1, firstName: "Kofi", lastName: "Yao" }), user({ id: 2, firstName: "Aya", lastName: "Koné" }), user({ id: 3 })]
  const useCase = new ArchiveSchoolStaff({
    staff: staffs,
    schools: stub<SchoolRepositoryPort>({
      findById: async ({ id }) => (id === 31 || id === 32 ? school({ id, status: schoolStatus }) : null),
    }),
    users: stub<UserRepositoryPort>({ find: async ({ id }) => names.find((row) => row.id === id) ?? null }),
    sessions: stub<SessionRepositoryPort>({
      async destroyAllFor({ userId }) {
        const before = sessions.length
        sessions = sessions.filter((owner) => owner !== userId)
        return before - sessions.length
      },
    }),
    auditLog,
    policy: new RemoveSchoolStaffPolicy(),
    transaction,
    clock: fixedClock(NOW),
  })
  const archive = (targetPublicId = "aya", actor: Actor | null = KOFI) => useCase.call({ actor, targetPublicId })
  const archivedBy = () =>
    [...rows.values()].filter((row) => row.isArchived && row.userId !== 4).map((row) => [row.userId, row.archivedById, row.archivedAt])
  return { archive, archivedBy, sessions: () => sessions, auditLog, transaction }
}

test("ID-12 : Kofi retire Aya : archivée par Kofi, toutes ses sessions fermées, journal school_staff.archived", async () => {
  const { archive, archivedBy, sessions, auditLog, transaction } = setup()
  const result = await archive()
  expect(result).toMatchObject({ ok: true, value: { staff: { userId: 2 }, user: { displayName: "Aya Koné" } } })
  expect(archivedBy()).toEqual([[2, 1, NOW]])
  expect(sessions()).toEqual([1, 3])
  expect(transaction.calls).toBe(1)
  expect(auditLog.events).toEqual([
    {
      action: "school_staff.archived",
      actorId: 1,
      at: NOW,
      subjectType: "User",
      subjectId: 2,
      metadata: { school_id: 31, joined_via: "code" },
    },
  ])
})

test.each([
  ["ID-13 : un nouvel arrivant est refusé", "u1", AYA, "forbidden", {}],
  ["ID-14 : soi-même est refusé", "u1", KOFI, "forbidden", {}],
  ["ID-15 : une direction d'un autre établissement est introuvable", "zadi", KOFI, "not_found", {}],
  ["ID-16 : l'établissement inactif est refusé", "aya", KOFI, "forbidden", { schoolStatus: "inactive" }],
  ["une cible inconnue est introuvable", "inconnu", KOFI, "not_found", {}],
  ["une cible déjà archivée est introuvable", "gone", KOFI, "not_found", {}],
  ["l'équipe content est refusée", "aya", team("content", 50), "forbidden", {}],
  ["le visiteur est refusé", "aya", null, "forbidden", {}],
])("%s, rien n'est écrit", async (_title, target, actor, code, options) => {
  const { archive, archivedBy, sessions, auditLog, transaction } = setup(options)
  expect(await archive(target, actor)).toMatchObject({ ok: false, code })
  expect(archivedBy()).toEqual([])
  expect(sessions()).toEqual([2, 2, 1, 3])
  expect(auditLog.events).toEqual([])
  expect(transaction.calls).toBe(0)
})

test("deux onglets : la seconde archive ne trouve plus la cible active", async () => {
  const { archive, auditLog } = setup()
  expect((await archive()).ok).toBe(true)
  expect(await archive()).toMatchObject({ code: "not_found" })
  expect(auditLog.events).toHaveLength(1)
})

test.each([
  ["archive perdue dans la course", { lostRace: true }, "not_found"],
  ["un auteur retiré entre-temps est refusé une fois l'établissement verrouillé", { actorRemoved: true }, "forbidden"],
])("%s : ni sessions fermées ni journal", async (_title, options, code) => {
  const { archive, sessions, auditLog, transaction } = setup(options)
  expect(await archive()).toMatchObject({ ok: false, code })
  expect(transaction.calls).toBe(1)
  expect(sessions()).toEqual([2, 2, 1, 3])
  expect(auditLog.events).toEqual([])
})

test("Lot C : l'équipe field retire une direction de tout établissement, même nouvelle", async () => {
  const { archive, archivedBy, auditLog } = setup()
  const field = team("field", 50)
  expect((await archive("zadi", field)).ok).toBe(true)
  expect(archivedBy()).toEqual([[3, 50, NOW]])
  expect(auditLog.events.map(({ metadata }) => metadata)).toEqual([{ school_id: 32, joined_via: "code" }])
  expect((await archive("aya", field)).ok).toBe(true)
})
