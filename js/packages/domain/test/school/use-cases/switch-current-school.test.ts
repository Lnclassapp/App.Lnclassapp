import { expect, test } from "vitest"
import type { Actor } from "../../../src/identity/entities/actor.ts"
import type { SessionRepositoryPort } from "../../../src/identity/ports/session-repository-port.ts"
import { SwitchCurrentSchoolPolicy } from "../../../src/school/policies/switch-current-school-policy.ts"
import type { SchoolRepositoryPort } from "../../../src/school/ports/school-repository-port.ts"
import { SwitchCurrentSchool } from "../../../src/school/use-cases/switch-current-school.ts"
import { success } from "../../../src/shared/result.ts"
import { school, stub, student, teacher } from "../fakes.ts"

const [A, B, C] = [school({ id: 31, publicId: "sa" }), school({ id: 32, publicId: "sb" }), school({ id: 33, publicId: "sc" })]

/** revoked : la session a été supprimée entre la lecture et l'écriture (déconnexion sur un autre appareil). */
async function switchTo(schoolPublicId: string | null, options: { actor?: Actor | null; revoked?: boolean } = {}) {
  const { actor = teacher({ schoolId: 31 }), revoked = false } = options
  const writes: { id: number; schoolId: number | null }[] = []
  const schools = stub<SchoolRepositoryPort>({
    findByPublicId: async ({ publicId }) => [A, B, C].find((row) => row.publicId === publicId) ?? null,
    schoolIdsFor: async ({ teacherId }) => (teacherId === 7 ? [31, 32] : []),
  })
  const sessions = stub<SessionRepositoryPort>({
    async setCurrentSchool({ id, schoolId }) {
      if (revoked) return 0
      writes.push({ id, schoolId })
      return 1
    },
  })
  const useCase = new SwitchCurrentSchool({ schools, sessions, policy: new SwitchCurrentSchoolPolicy() })
  return { result: await useCase.call({ actor, sessionId: 5, schoolPublicId }), writes }
}

test("un enseignant de A et B passe sa session sur B et reçoit B", async () => {
  const { result, writes } = await switchTo("sb")
  expect(result).toEqual(success(B))
  expect(writes).toEqual([{ id: 5, schoolId: 32 }])
})

test.each([
  ["une session supprimée entre-temps", "sb", { revoked: true }, "not_found"],
  ["un établissement où il n'est pas rattaché", "sc", {}, "forbidden"],
  ["un établissement inconnu", "zz", {}, "not_found"],
  ["aucun établissement", null, {}, "not_found"],
  ["un élève", "sa", { actor: student() }, "forbidden"],
  ["un visiteur", "sa", { actor: null }, "forbidden"],
])("%s : refusé, la session n'est pas écrite", async (_title, publicId, options, code) => {
  const { result, writes } = await switchTo(publicId, options)
  expect(result).toMatchObject({ ok: false, code })
  expect(writes).toEqual([])
})
