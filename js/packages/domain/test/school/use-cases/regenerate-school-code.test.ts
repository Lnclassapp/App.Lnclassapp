import { expect, test } from "vitest"
import type { Actor } from "../../../src/identity/entities/actor.ts"
import type { School } from "../../../src/school/entities/school.ts"
import { SchoolCode } from "../../../src/school/entities/school-code.ts"
import { ManageSchoolStructurePolicy } from "../../../src/school/policies/manage-school-structure-policy.ts"
import type { SchoolRepositoryPort } from "../../../src/school/ports/school-repository-port.ts"
import { RegenerateSchoolCode } from "../../../src/school/use-cases/regenerate-school-code.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { failure, success } from "../../../src/shared/result.ts"
import { direction, FakeAuditLog, FakeTransaction, school, stub, teacher, team } from "../fakes.ts"

const NOW = new Date("2026-09-28T12:00:00Z")
const DIRECTION = direction({ userId: 8 })

/** conflicts : nombre de codes tirés refusés comme déjà pris, avant qu'un soit accepté ; status : celui des deux écoles. */
async function regenerate(options: { publicId?: string; actor?: Actor | null; conflicts?: number; status?: string } = {}) {
  const { publicId = "sch-lca", actor = team("field"), conflicts = 0, status = "active" } = options
  const stored = [school({ schoolCode: "k7m4qz", status }), school({ id: 32, publicId: "sch-lmb", schoolCode: "abc234", status })]
  const attempts: { id: number; schoolCode: string; at: Date }[] = []
  const schools = stub<SchoolRepositoryPort>({
    findByPublicId: async (input) => stored.find((row) => row.publicId === input.publicId) ?? null,
    async replaceSchoolCode(input) {
      attempts.push(input)
      if (attempts.length <= conflicts) return failure("conflict")
      const index = stored.findIndex(({ id }) => id === input.id)
      const replaced = school({ id: input.id, publicId: stored[index]?.publicId ?? null, schoolCode: input.schoolCode, status })
      stored[index] = replaced
      return success(replaced)
    },
  })
  const auditLog = new FakeAuditLog()
  const transaction = new FakeTransaction()
  const useCase = new RegenerateSchoolCode({
    schools,
    auditLog,
    policy: new ManageSchoolStructurePolicy(),
    transaction,
    clock: fixedClock(NOW),
  })
  const result = await useCase.call({ actor, publicId })
  return { result, attempts, codes: stored.map(({ schoolCode }) => schoolCode), auditLog, transaction }
}

const audited = (actorId: number) => ({
  action: "school.changed",
  actorId,
  at: NOW,
  subjectType: "School",
  subjectId: 31,
  metadata: { change: "code_regenerated", public_id: "sch-lca" },
})

test("CE-07 : tire un nouveau code valide, l'écrit daté et trace la régénération, en une transaction", async () => {
  const { result, attempts, codes, auditLog, transaction } = await regenerate()
  const code = (result as { value: School }).value.schoolCode
  expect(SchoolCode.isValid(code)).toBe(true)
  expect(code).not.toBe("k7m4qz")
  expect(attempts).toEqual([{ id: 31, schoolCode: code, at: NOW }])
  expect(codes[0]).toBe(code)
  expect(transaction.calls).toBe(1)
  expect(auditLog.events).toEqual([audited(7)])
})

test("un code déjà pris est retiré au sort, jusqu'à cinq fois", async () => {
  const { result, attempts, auditLog } = await regenerate({ conflicts: 4 })
  expect(new Set(attempts.map(({ schoolCode }) => schoolCode)).size).toBe(5)
  expect(result).toMatchObject({ ok: true, value: { schoolCode: attempts.at(-1)?.schoolCode } })
  expect(auditLog.events).toHaveLength(1)
})

test("au-delà de cinq refus : conflict, rien n'est tracé", async () => {
  const { result, attempts, codes, auditLog } = await regenerate({ conflicts: 5 })
  expect(result).toMatchObject({ ok: false, code: "conflict" })
  expect(attempts).toHaveLength(RegenerateSchoolCode.ATTEMPTS)
  expect(codes[0]).toBe("k7m4qz")
  expect(auditLog.events).toEqual([])
})

test("GD-05 : l'équipe régénère le code de tout établissement, actif ou non", async () => {
  const { result, codes } = await regenerate({ publicId: "sch-lmb", status: "inactive" })
  expect(result.ok).toBe(true)
  expect(codes[1]).not.toBe("abc234")
})

test("GD-04 : la direction de A change le code de A, tracé à son nom ; B n'est pas touché", async () => {
  const { codes, auditLog } = await regenerate({ actor: DIRECTION })
  expect(codes[0]).not.toBe("k7m4qz")
  expect(codes[1]).toBe("abc234")
  expect(auditLog.events).toEqual([audited(8)])
})

test.each([
  ["CE-08 : un enseignant", { actor: teacher({ schoolId: 31 }) }, "forbidden"],
  ["CE-08 : un visiteur", { actor: null }, "forbidden"],
  ["un établissement inconnu, avant la policy, pour l'équipe", { publicId: "inconnu" }, "not_found"],
  ["un établissement inconnu, pour la direction", { publicId: "inconnu", actor: DIRECTION }, "not_found"],
  ["GD-06 : la direction de A sur l'établissement B", { publicId: "sch-lmb", actor: DIRECTION }, "forbidden"],
  ["GD-07 : la direction d'un établissement inactif", { actor: DIRECTION, status: "inactive" }, "forbidden"],
])("%s : refusé, rien n'est écrit", async (_title, options, code) => {
  const { result, attempts, codes, auditLog, transaction } = await regenerate(options)
  expect(result).toMatchObject({ ok: false, code })
  expect(codes).toEqual(["k7m4qz", "abc234"])
  expect([attempts, auditLog.events]).toEqual([[], []])
  expect(transaction.calls).toBe(0)
})
