import { expect, test } from "vitest"
import type { Actor } from "../../../src/identity/entities/actor.ts"
import type { UserRepositoryPort } from "../../../src/identity/ports/user-repository-port.ts"
import { Staff } from "../../../src/school/entities/staff.ts"
import { RestoreSchoolStaffPolicy } from "../../../src/school/policies/restore-school-staff-policy.ts"
import type { StaffRepositoryPort } from "../../../src/school/ports/staff-repository-port.ts"
import { RestoreSchoolStaff } from "../../../src/school/use-cases/restore-school-staff.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { failure } from "../../../src/shared/result.ts"
import { daysBefore, direction, FakeAuditLog, FakeTransaction, staff, stub, team, user } from "../fakes.ts"

const NOW = new Date("2026-10-04T09:00:00Z")
const ARCHIVED = { archivedAt: daysBefore(NOW, 1), archivedById: 99 }

/** byCodeActive : les arrivées actives par le code que compte le dépôt ; headActive : un autre chef est actif (ADR-0092 §4.3). */
function setup({ byCodeActive = 2, headActive = false, position = "deputy" } = {}) {
  const rows = [
    staff({ userId: 1 }),
    staff({ userId: 2, userPublicId: "aya", position, ...ARCHIVED }),
    staff({ userId: 3, userPublicId: "awa", joinedVia: "invitation", ...ARCHIVED }),
  ]
  const caps: number[] = []
  const staffs = stub<StaffRepositoryPort>({
    findByPublicId: async ({ publicId }) => rows.find((row) => row.userPublicId === publicId) ?? null,
    async restore({ userId, cap }) {
      caps.push(cap)
      const index = rows.findIndex((row) => row.userId === userId)
      const row = rows[index]
      if (!row?.isArchived) return "not_archived"
      if (row.isByCode && byCodeActive >= cap) return "cap_reached"
      if (row.isHead && headActive) return "head_taken"
      rows[index] = staff({ ...row, archivedAt: null, archivedById: null })
      return "restored"
    },
  })
  const names = [user({ id: 2, firstName: "Aya", lastName: "Koné" }), user({ id: 3, firstName: "Awa", lastName: "Diallo" })]
  const auditLog = new FakeAuditLog()
  const transaction = new FakeTransaction()
  const useCase = new RestoreSchoolStaff({
    staff: staffs,
    users: stub<UserRepositoryPort>({ find: async ({ id }) => names.find((row) => row.id === id) ?? null }),
    auditLog,
    policy: new RestoreSchoolStaffPolicy(),
    transaction,
    clock: fixedClock(NOW),
  })
  const restore = (targetPublicId = "aya", actor: Actor | null = team("admin", 50)) => useCase.call({ actor, targetPublicId })
  return { restore, caps, archived: () => rows.filter((row) => row.isArchived).map((row) => row.userId), auditLog, transaction }
}

test("ID-19 : l'équipe admin restaure Aya (2 actives par le code) : active, journal school_staff.restored", async () => {
  const { restore, caps, archived, auditLog, transaction } = setup()
  expect(await restore()).toMatchObject({ ok: true, value: { staff: { userId: 2 }, user: { displayName: "Aya Koné" } } })
  expect(archived()).toEqual([3])
  expect(caps).toEqual([Staff.CODE_CAP])
  expect(transaction.calls).toBe(1)
  expect(auditLog.events).toEqual([
    {
      action: "school_staff.restored",
      actorId: 50,
      at: NOW,
      subjectType: "User",
      subjectId: 2,
      metadata: { school_id: 31, joined_via: "code" },
    },
  ])
})

test("ED-25 : l'ancien chef ne se restaure pas tant qu'un autre chef est actif : head_taken, rien n'est écrit", async () => {
  const { restore, archived, auditLog } = setup({ byCodeActive: 0, headActive: true, position: "head" })
  expect(await restore()).toEqual(failure("conflict", { base: ["head_taken"] }))
  expect(archived()).toEqual([2, 3])
  expect(auditLog.events).toEqual([])
})

test("ID-20 : 3 actives par le code : cap_reached, Aya reste archivée ; une invitée se restaure", async () => {
  const { restore, archived, auditLog } = setup({ byCodeActive: 3 })
  expect(await restore()).toEqual(failure("conflict", { base: ["cap_reached"] }))
  expect(archived()).toEqual([2, 3])
  expect(auditLog.events).toEqual([])
  expect((await restore("awa")).ok).toBe(true)
  expect(archived()).toEqual([2])
  expect(auditLog.events.map(({ metadata }) => metadata)).toEqual([{ school_id: 31, joined_via: "invitation" }])
})

test("l'équipe field restaure aussi", async () => {
  const { restore, auditLog } = setup()
  expect((await restore("aya", team("field", 51))).ok).toBe(true)
  expect(auditLog.events.map(({ actorId }) => actorId)).toEqual([51])
})

test.each([
  ["ID-21 : l'équipe content", "aya", team("content", 52), "forbidden"],
  ["ID-21 : la direction", "aya", direction({ userId: 1 }), "forbidden"],
  ["ID-21 : le visiteur", "aya", null, "forbidden"],
  ["une cible inconnue", "inconnu", team("admin", 50), "not_found"],
])("%s : refusé, rien n'est tenté", async (_title, target, actor, code) => {
  const { restore, caps, archived, auditLog } = setup()
  expect(await restore(target, actor)).toMatchObject({ ok: false, code })
  expect(archived()).toEqual([2, 3])
  expect([caps, auditLog.events]).toEqual([[], []])
})

test("une cible déjà active est introuvable, sans journal", async () => {
  const { restore, auditLog } = setup()
  expect(await restore("u1")).toMatchObject({ code: "not_found" })
  expect(auditLog.events).toEqual([])
})

test("deux onglets : la seconde restauration ne trouve plus la cible archivée", async () => {
  const { restore, auditLog } = setup()
  expect((await restore()).ok).toBe(true)
  expect(await restore()).toMatchObject({ code: "not_found" })
  expect(auditLog.events).toHaveLength(1)
})
