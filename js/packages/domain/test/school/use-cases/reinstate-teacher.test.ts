import { expect, test } from "vitest"
import type { Actor } from "../../../src/identity/entities/actor.ts"
import type { User } from "../../../src/identity/entities/user.ts"
import type { UserRepositoryPort } from "../../../src/identity/ports/user-repository-port.ts"
import { TeacherDeparture } from "../../../src/school/entities/teacher-departure.ts"
import { ManageSchoolTeachersPolicy } from "../../../src/school/policies/manage-school-teachers-policy.ts"
import type { SchoolRepositoryPort } from "../../../src/school/ports/school-repository-port.ts"
import type { TeacherDepartureRepositoryPort } from "../../../src/school/ports/teacher-departure-repository-port.ts"
import { ReinstateTeacher } from "../../../src/school/use-cases/reinstate-teacher.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { failure, success } from "../../../src/shared/result.ts"
import { daysBefore, direction, FakeAuditLog, FakeTeacherMaterials, FakeTransaction, school, stub, teacher, team, user } from "../fakes.ts"

const NOW = new Date("2026-10-01T09:00:00Z")
const AWA = user({ id: 50, publicId: "usr-awa" })
const departure = ({ schoolId = 31, reinstatedAt = null }: { schoolId?: number; reinstatedAt?: Date | null } = {}): TeacherDeparture =>
  new TeacherDeparture({
    id: 9,
    teacherId: 50,
    schoolId,
    detachedById: 7,
    detachedAt: daysBefore(NOW, 1),
    reinstatedById: reinstatedAt && 7,
    reinstatedAt,
  })
type Options = {
  actor?: Actor | null
  schoolId?: number
  publicId?: string
  departures?: TeacherDeparture[]
  account?: User
  /** Ses autres établissements, rejoints entre-temps. */
  elsewhere?: number[]
  refuseAttach?: string
  /** Le statut de l'établissement 31 ; null : il n'existe pas. */
  status?: string | null
}

async function reinstate(options: Options = {}) {
  const { actor = direction(), schoolId = 31, publicId = "usr-awa", departures = [departure()], account = AWA } = options
  const { elsewhere = [], refuseAttach, status = "active" } = options
  const attached: unknown[] = []
  const closed: unknown[] = []
  const auditLog = new FakeAuditLog()
  const transaction = new FakeTransaction()
  const teacherMaterials = new FakeTeacherMaterials()
  const useCase = new ReinstateTeacher({
    users: stub<UserRepositoryPort>({ findByPublicId: async (input) => (input.publicId === account.publicId ? account : null) }),
    schools: stub<SchoolRepositoryPort>({
      async findById({ id }) {
        if (id === 31) return status === null ? null : school({ id, status })
        return id === 32 ? school({ id }) : null
      },
      // Le principal se décide ici, sous le verrou (ADR-0094 §4.5) : aucun autre établissement.
      async attachTeacherWithinCap(input) {
        if (refuseAttach) return failure("conflict", { base: [refuseAttach] })
        const primary = elsewhere.length === 0
        attached.push({ ...input, primary })
        return success(primary)
      },
    }),
    departures: stub<TeacherDepartureRepositoryPort>({
      openFor: async (input) =>
        departures.find((row) => row.teacherId === input.teacherId && row.schoolId === input.schoolId && row.isOpen) ?? null,
      async close(input) {
        closed.push(input)
      },
    }),
    auditLog,
    policy: new ManageSchoolTeachersPolicy(),
    transaction,
    clock: fixedClock(NOW),
    teacherMaterials,
  })
  const result = await useCase.call({ actor, schoolId, teacherPublicId: publicId })
  return { result, attached, closed, materials: teacherMaterials.calls, audited: auditLog.events, transaction }
}

test("GD-19 : réattaché en école principale, départ clos, ses matières retrouvées (ADR-0103 §4.4), journal", async () => {
  const { result, attached, closed, materials, audited, transaction } = await reinstate()
  expect(result).toEqual(success(AWA))
  expect(attached).toEqual([{ teacherId: 50, schoolId: 31, primary: true, cap: 3, at: NOW }])
  expect(closed).toEqual([{ id: 9, reinstatedById: 7, at: NOW }])
  expect(materials).toEqual([["inherit", 50, 31, null, NOW]])
  expect(audited).toEqual([
    { action: "teacher.reinstated", actorId: 7, at: NOW, subjectType: "User", subjectId: 50, metadata: { school_id: 31 } },
  ])
  expect(transaction.calls).toBe(1)
})

test.each<[string, Options, string]>([
  ["GD-20 : la direction de A sur l'établissement B", { schoolId: 32, departures: [departure({ schoolId: 32 })] }, "forbidden"],
  ["établissement inactif", { status: "inactive" }, "forbidden"],
  ["établissement en brouillon", { status: "draft" }, "forbidden"],
  ["établissement inconnu", { status: null }, "forbidden"],
  ["l'équipe", { actor: team("admin", 8) }, "forbidden"],
  ["un enseignant", { actor: teacher({ userId: 8, schoolId: 31 }) }, "forbidden"],
  ["un visiteur", { actor: null }, "forbidden"],
  ["compte inconnu", { publicId: "usr-x" }, "not_found"],
  ["compte non enseignant", { account: user({ id: 50, publicId: "usr-awa", role: "school_admin" }) }, "not_found"],
  ["compte anonymisé", { account: user({ id: 50, publicId: "usr-awa", anonymizedAt: NOW }) }, "not_found"],
  ["jamais retiré", { departures: [] }, "not_found"],
  ["déjà réintégré", { departures: [departure({ reinstatedAt: new Date(NOW.getTime() - 3_600_000) })] }, "not_found"],
  ["retiré d'un autre établissement", { departures: [departure({ schoolId: 32 })] }, "not_found"],
])("%s : refusé, rien n'est écrit", async (_title, options, code) => {
  const { result, attached, closed, audited } = await reinstate(options)
  expect(result).toMatchObject({ ok: false, code })
  expect([attached, closed, audited]).toEqual([[], [], []])
})

test("ME-21 : il a rejoint un autre établissement entre-temps : réintégré en secondaire, départ clos", async () => {
  const { result, attached, closed } = await reinstate({ elsewhere: [32] })
  expect(result.ok).toBe(true)
  expect(attached).toMatchObject([{ schoolId: 31, primary: false }])
  expect(closed).toHaveLength(1)
})

test.each([
  ["ME-22 : au plafond, sous verrou", "schools_limit"],
  ["un rattachement refusé par la base", "already_attached"],
])("%s : conflict %s, départ ouvert, ni matières ni journal", async (_title, refuseAttach) => {
  const { result, closed, materials, audited } = await reinstate({ elsewhere: [32, 33, 34], refuseAttach })
  expect(result).toEqual(failure("conflict", { base: [refuseAttach] }))
  expect([closed, materials, audited]).toEqual([[], [], []])
})
