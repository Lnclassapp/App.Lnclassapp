import { expect, test } from "vitest"
import { DeletionRequestInput } from "../../../src/identity/dtos/deletion-request-input.ts"
import type { Actor } from "../../../src/identity/entities/actor.ts"
import { DeletionRequest } from "../../../src/identity/entities/deletion-request.ts"
import { DeleteUserPolicy } from "../../../src/identity/policies/delete-user-policy.ts"
import type { DeletionRequestRepositoryPort } from "../../../src/identity/ports/deletion-request-repository-port.ts"
import { RecordDeletionRequest } from "../../../src/identity/use-cases/record-deletion-request.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { failure, success } from "../../../src/shared/result.ts"
import { actor, codeOf, DAY, FakeTransaction, fake, fakeAudit, fakeUsers, granted, later, refusal, user } from "../fakes.ts"

const NOW = new Date("2026-10-02T10:00:00Z")
const ACCOUNTS = [
  user("student", 8, { publicId: "stu8", firstName: "Awa", lastName: "Koné", contact: "0100000008" }),
  user("student", 9, { publicId: "stu9", firstName: "Compte", lastName: "supprimé", anonymizedAt: later(NOW, -DAY) }),
  user("teacher", 10, { publicId: "tea10", firstName: "Yao", lastName: "Brou", contact: "0500000010" }),
]
const pendingOf = (userId: number) => new DeletionRequest({ id: 3, userId, requestedOn: "2026-09-01", status: "pending" })

type Options = { by?: Actor | null; target?: string; requestedOn?: string; pending?: DeletionRequest | null; race?: boolean }
/** race : un autre membre a noté la même demande entre la vérification et l'écriture. */
async function record(options: Options = {}) {
  const {
    by = actor("team", 7, { teamRole: "admin" }),
    target = "stu8",
    requestedOn = "2026-09-20",
    pending = null,
    race = false,
  } = options
  const requests = fake<DeletionRequestRepositoryPort>({
    pendingFor: async ({ userId }) => (pending?.userId === userId ? pending : null),
    record: async (input) =>
      race
        ? failure("conflict", { base: ["already_pending"] })
        : success(new DeletionRequest({ id: 1, userId: input.userId, requestedOn: input.requestedOn, status: "pending" })),
  })
  const [auditLog, transaction] = [fakeAudit(), new FakeTransaction()]
  const deps = { users: fakeUsers(ACCOUNTS), deletionRequests: requests, auditLog, transaction }
  const useCase = new RecordDeletionRequest({ ...deps, policy: new DeleteUserPolicy(), clock: fixedClock(NOW) })
  const result = await useCase.call({ actor: by, targetPublicId: target, dto: new DeletionRequestInput({ requestedOn }) })
  return { result, requests, auditLog, transaction }
}

test("la demande est notée avec sa date de réception et le membre de l'équipe, en une transaction, au journal", async () => {
  const { result, requests, auditLog, transaction } = await record()
  expect(granted(result)).toEqual(new DeletionRequest({ id: 1, userId: 8, requestedOn: "2026-09-20", status: "pending" }))
  expect(requests.received("record")).toEqual([{ userId: 8, requestedOn: "2026-09-20", recordedById: 7, at: NOW }])
  const metadata = { requested_on: "2026-09-20" }
  expect(auditLog.received("record")).toEqual([
    { action: "user.deletion_requested", actorId: 7, at: NOW, subjectType: "User", subjectId: 8, metadata },
  ])
  expect(transaction.calls).toBe(1)
})

test.each<[string, Options]>([
  ["une demande reçue aujourd'hui", { requestedOn: "2026-10-02" }],
  ["la demande en attente d'un autre compte ne bloque pas", { pending: pendingOf(99) }],
])("%s est notée", async (_title, options) => {
  expect(codeOf((await record(options)).result)).toBe("ok")
})

test.each<[string, Options, string, object]>([
  ["l'équipe contenu", { by: actor("team", 7, { teamRole: "content" }) }, "forbidden", {}],
  ["l'équipe terrain", { by: actor("team", 7, { teamRole: "field" }) }, "forbidden", {}],
  ["un élève", { by: actor("student", 8) }, "forbidden", {}],
  ["un enseignant", { by: actor("teacher", 10) }, "forbidden", {}],
  ["une direction", { by: actor("school_admin", 12, { schoolId: 3 }) }, "forbidden", {}],
  ["un visiteur", { by: null }, "forbidden", {}],
  ["le compte d'un enseignant", { target: "tea10" }, "forbidden", {}],
  ["un compte inconnu", { target: "inconnu" }, "not_found", {}],
  ["un compte déjà effacé", { target: "stu9" }, "conflict", { base: ["already_anonymized"] }],
  ["une date absente", { requestedOn: "" }, "invalid", { requested_on: ["blank"] }],
  ["une date illisible", { requestedOn: "pas une date" }, "invalid", { requested_on: ["blank"] }],
  ["une date future", { requestedOn: "2026-10-03" }, "invalid", { requested_on: ["in_future"] }],
  ["une demande déjà en attente", { pending: pendingOf(8) }, "conflict", { base: ["already_pending"] }],
])("refuse, sans écriture : %s", async (_title, options, code, errors) => {
  const { result, requests, auditLog, transaction } = await record(options)
  expect(refusal(result)).toEqual([code, errors])
  expect(requests.received("record")).toEqual([])
  expect(auditLog.called).toEqual([])
  expect(transaction.calls).toBe(0)
})

test("une demande notée en même temps par un autre membre est un conflit, sans audit", async () => {
  const { result, auditLog } = await record({ race: true })
  expect(refusal(result)).toEqual(["conflict", { base: ["already_pending"] }])
  expect(auditLog.called).toEqual([])
})
