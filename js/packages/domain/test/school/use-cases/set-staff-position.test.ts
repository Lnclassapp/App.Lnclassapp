import { expect, test } from "vitest"
import type { Actor } from "../../../src/identity/entities/actor.ts"
import type { UserRepositoryPort } from "../../../src/identity/ports/user-repository-port.ts"
import { StaffPositionInput } from "../../../src/school/dtos/staff-position-input.ts"
import { SetStaffPositionPolicy } from "../../../src/school/policies/set-staff-position-policy.ts"
import type { StaffRepositoryPort } from "../../../src/school/ports/staff-repository-port.ts"
import { SetStaffPosition } from "../../../src/school/use-cases/set-staff-position.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { failure } from "../../../src/shared/result.ts"
import { direction, FakeAuditLog, FakeTransaction, staff, stub, team, user } from "../fakes.ts"

const NOW = new Date("2026-10-16T09:00:00Z")
type Options = {
  target?: string
  actor?: Actor | null
  archivedAt?: Date | null
  headActive?: boolean
  /** La direction est retirée entre sa lecture et le verrou de l'établissement. */
  gone?: boolean
  /** La fonction lue sous le verrou, quand elle diffère de celle de la première lecture. */
  lockedPrevious?: string
}

async function change(position: string | null, options: Options = {}) {
  const { target = "u2", actor = team("field", 50), archivedAt = null, headActive = false, gone = false, lockedPrevious } = options
  const row = staff({ userId: 2, position: "secretary", archivedAt, archivedById: archivedAt && 99 })
  const writes: [number, string][] = []
  const auditLog = new FakeAuditLog()
  const transaction = new FakeTransaction()
  const useCase = new SetStaffPosition({
    staff: stub<StaffRepositoryPort>({
      findByPublicId: async ({ publicId }) => (publicId === row.userPublicId ? row : null),
      async setPosition({ userId, position: next }) {
        if (gone) return "not_found"
        if (row.position === next) return "unchanged"
        if (next === "head" && headActive) return "head_taken"
        writes.push([userId, next])
        return ["set", lockedPrevious ?? row.position]
      },
    }),
    users: stub<UserRepositoryPort>({ find: async ({ id }) => user({ id }) }),
    auditLog,
    policy: new SetStaffPositionPolicy(),
    transaction,
    clock: fixedClock(NOW),
  })
  const result = await useCase.call({ actor, targetPublicId: target, dto: new StaffPositionInput({ position }) })
  return { result, writes, auditLog, transaction }
}

test("ED-23 : le secrétaire devient éducateur ; journal avec l'ancienne et la nouvelle fonction", async () => {
  const { result, writes, auditLog, transaction } = await change("educator")
  expect(result).toMatchObject({ ok: true, value: { position: "educator", user: { displayName: "Awa Koné" } } })
  expect(writes).toEqual([[2, "educator"]])
  expect(transaction.calls).toBe(1)
  expect(auditLog.events).toEqual([
    {
      action: "school_staff.position_set",
      actorId: 50,
      at: NOW,
      subjectType: "User",
      subjectId: 2,
      metadata: { school_id: 31, from: "secretary", to: "educator" },
    },
  ])
})

test("le journal porte l'ancienne fonction lue sous le verrou, pas celle de la première lecture", async () => {
  const { auditLog } = await change("educator", { lockedPrevious: "deputy" })
  expect(auditLog.events).toMatchObject([{ metadata: { from: "deputy", to: "educator" } }])
})

test("la même fonction : succès sans écriture ni journal", async () => {
  const { result, writes, auditLog } = await change("secretary")
  expect(result.ok).toBe(true)
  expect([writes, auditLog.events]).toEqual([[], []])
})

test("ED-24 : chef d'établissement alors qu'un autre est actif : conflict sur la fonction, rien n'est écrit", async () => {
  const { result, writes, auditLog } = await change("head", { headActive: true })
  expect(result).toEqual(failure("conflict", { position: ["head_taken"] }))
  expect([writes, auditLog.events]).toEqual([[], []])
})

test.each([null, "", "principal"])("la fonction %j est invalide, avant toute lecture", async (position) => {
  const { result, transaction } = await change(position)
  expect(result).toMatchObject({ code: "invalid" })
  expect(Object.keys((result as { errors: object }).errors)).toEqual(["position"])
  expect(transaction.calls).toBe(0)
})

test.each<[string, Options, string]>([
  ["une direction inconnue", { target: "nobody" }, "not_found"],
  ["une direction archivée", { archivedAt: NOW }, "not_found"],
  ["une direction retirée entre sa lecture et le verrou", { gone: true }, "not_found"],
  ["ED-21 : une direction", { actor: direction({ userId: 2 }) }, "forbidden"],
  ["ED-22 : l'équipe content", { actor: team("content", 51) }, "forbidden"],
  ["le visiteur", { actor: null }, "forbidden"],
])("%s : refusé, rien n'est écrit ni journalisé", async (_title, options, code) => {
  const { result, writes, auditLog } = await change("educator", options)
  expect(result).toMatchObject({ ok: false, code })
  expect([writes, auditLog.events]).toEqual([[], []])
})
