import { expect, test } from "vitest"
import type { Actor } from "../../../src/identity/entities/actor.ts"
import { DeletionRequest } from "../../../src/identity/entities/deletion-request.ts"
import { DeleteUserPolicy } from "../../../src/identity/policies/delete-user-policy.ts"
import type { DeletionRequestRepositoryPort } from "../../../src/identity/ports/deletion-request-repository-port.ts"
import { CancelDeletionRequest } from "../../../src/identity/use-cases/cancel-deletion-request.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { actor, codeOf, FakeTransaction, fake, fakeAudit, fakeUsers, granted, user } from "../fakes.ts"

const NOW = new Date("2026-10-02T10:00:00Z")
const ADMIN = actor("team", 7, { teamRole: "admin" })
const STUDENT = user("student", 8, { publicId: "stu8", firstName: "Awa", lastName: "Koné", contact: "0100000008" })
const TEACHER = user("teacher", 10, { publicId: "tea10", firstName: "Yao", lastName: "Brou", contact: "0500000010" })
const PENDING = new DeletionRequest({ id: 3, userId: 8, requestedOn: "2026-09-20", status: "pending" })

type Options = { by?: Actor | null; target?: string; pending?: DeletionRequest | null; race?: boolean }
/** race : la demande a été close par quelqu'un d'autre entre la vérification et l'écriture. */
async function cancel({ by = ADMIN, target = "stu8", pending = PENDING, race = false }: Options = {}) {
  const requests = fake<DeletionRequestRepositoryPort>({
    pendingFor: async () => pending,
    close: async ({ status }) => (race || !pending ? null : pending.with({ status })),
  })
  const [auditLog, transaction] = [fakeAudit(), new FakeTransaction()]
  const deps = { users: fakeUsers([STUDENT, TEACHER]), deletionRequests: requests, auditLog, transaction }
  const useCase = new CancelDeletionRequest({ ...deps, policy: new DeleteUserPolicy(), clock: fixedClock(NOW) })
  return { result: await useCase.call({ actor: by, targetPublicId: target }), requests, auditLog, transaction }
}

test("la demande en attente est annulée par le membre de l'équipe, au journal avec sa date de réception", async () => {
  const { result, requests, auditLog, transaction } = await cancel()
  expect(granted(result)).toEqual(PENDING.with({ status: "cancelled" }))
  expect(requests.received("close")).toEqual([{ userId: 8, status: "cancelled", closedById: 7, at: NOW }])
  const metadata = { requested_on: "2026-09-20" }
  expect(auditLog.received("record")).toEqual([
    { action: "user.deletion_request_cancelled", actorId: 7, at: NOW, subjectType: "User", subjectId: 8, metadata },
  ])
  expect(transaction.calls).toBe(1)
})

test.each<[string, Options, string]>([
  ["l'équipe contenu est refusée", { by: actor("team", 7, { teamRole: "content" }) }, "forbidden"],
  ["l'équipe terrain est refusée", { by: actor("team", 7, { teamRole: "field" }) }, "forbidden"],
  ["un élève est refusé", { by: actor("student", 8) }, "forbidden"],
  ["un enseignant est refusé", { by: actor("teacher", 10) }, "forbidden"],
  ["une direction est refusée", { by: actor("school_admin", 12, { schoolId: 3 }) }, "forbidden"],
  ["un visiteur est refusé", { by: null }, "forbidden"],
  ["un compte inconnu est introuvable", { target: "inconnu" }, "not_found"],
  ["le compte d'un enseignant est refusé", { target: "tea10" }, "forbidden"],
  ["un compte sans demande en attente n'a rien à annuler", { pending: null }, "not_found"],
])("%s, sans écriture", async (_title, options, code) => {
  const { result, requests, auditLog, transaction } = await cancel(options)
  expect(codeOf(result)).toBe(code)
  expect(requests.received("close")).toEqual([])
  expect(auditLog.called).toEqual([])
  expect(transaction.calls).toBe(0)
})

test("une demande close entre-temps n'est ni annulée deux fois, ni écrite au journal", async () => {
  const { result, auditLog } = await cancel({ race: true })
  expect(codeOf(result)).toBe("not_found")
  expect(auditLog.called).toEqual([])
})
