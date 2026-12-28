import { expect, test } from "vitest"
import type { UsageDataEraserPort } from "../../../src/analytics/ports/usage-data-eraser-port.ts"
import type { LearningDataEraserPort } from "../../../src/assessment/ports/learning-data-eraser-port.ts"
import type { MembershipRepositoryPort } from "../../../src/classroom/ports/membership-repository-port.ts"
import type { PushDataEraserPort } from "../../../src/communication/ports/push-data-eraser-port.ts"
import { DeletionRequestInput } from "../../../src/identity/dtos/deletion-request-input.ts"
import type { Actor } from "../../../src/identity/entities/actor.ts"
import { DeleteUserPolicy } from "../../../src/identity/policies/delete-user-policy.ts"
import type { DeletionRequestRepositoryPort } from "../../../src/identity/ports/deletion-request-repository-port.ts"
import type { InvitationRepositoryPort } from "../../../src/identity/ports/invitation-repository-port.ts"
import type { PinRecoveryRepositoryPort } from "../../../src/identity/ports/pin-recovery-repository-port.ts"
import type { SecondFactorRepositoryPort } from "../../../src/identity/ports/second-factor-repository-port.ts"
import { AnonymizeUser } from "../../../src/identity/use-cases/anonymize-user.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import {
  actor,
  codeOf,
  DAY,
  FakeTransaction,
  fake,
  fakeAttempts,
  fakeAudit,
  fakePhotos,
  fakeSessions,
  fakeUsers,
  granted,
  later,
  PHOTO,
  refusal,
  user,
} from "../fakes.ts"

const NOW = new Date("2026-10-02T10:00:00Z")
const TEAM = actor("team", 7, { teamRole: "admin" })
const STUDENT = user("student", 8, { publicId: "stu8", firstName: "Awa", lastName: "Koné", contact: "0100000008", gender: "female" })
const GONE = user("student", 9, { publicId: "stu9", firstName: "Compte", lastName: "supprimé", anonymizedAt: later(NOW, -DAY) })
const TEACHER = user("teacher", 10, { publicId: "tea10", firstName: "Yao", lastName: "Brou", contact: "0500000010" })
const MEMBER = user("team", 11, { publicId: "team11", teamRole: "admin", firstName: "Ali", lastName: "Sow", contact: "0700000011" })

function setup() {
  const transaction = new FakeTransaction()
  /** Pour chaque effacement et la clôture : la transaction était-elle ouverte ? */
  const inTransaction: boolean[] = []
  const erase = async (): Promise<true> => {
    inTransaction.push(transaction.isOpen)
    return true
  }
  const ports = {
    users: fakeUsers([STUDENT, GONE, TEACHER, MEMBER], { anonymize: async () => true }),
    sessions: fakeSessions(),
    secondFactors: fake<SecondFactorRepositoryPort>({ reset: async () => true }),
    pinRecoveries: fake<PinRecoveryRepositoryPort>({ destroyAllFor: async () => 1 }),
    loginAttempts: fakeAttempts(),
    invitations: fake<InvitationRepositoryPort>({ destroyAllFor: async () => 1 }),
    memberships: fake<MembershipRepositoryPort>({ leaveAll: async () => {} }),
    photos: fakePhotos(new Map([[8, PHOTO]])),
    auditLog: fakeAudit(),
    learningData: fake<LearningDataEraserPort>({ eraseFor: erase }),
    pushData: fake<PushDataEraserPort>({ eraseFor: erase }),
    usageData: fake<UsageDataEraserPort>({ eraseFor: erase }),
    deletionRequests: fake<DeletionRequestRepositoryPort>({
      close: async () => {
        await erase()
        return null
      },
    }),
  }
  const anonymize = ({
    by = TEAM,
    target = STUDENT.publicId,
    requestedOn = "2026-09-20",
  }: {
    by?: Actor | null
    target?: string
    requestedOn?: string
  } = {}) =>
    new AnonymizeUser({ ...ports, transaction, policy: new DeleteUserPolicy(), clock: fixedClock(NOW) }).call({
      actor: by,
      targetPublicId: target,
      dto: new DeletionRequestInput({ requestedOn }),
    })
  const expectNothingWritten = () => {
    const { users, ...others } = ports
    expect(users.received("anonymize")).toEqual([])
    expect(Object.values(others).flatMap((port) => port.called)).toEqual([])
    expect(transaction.calls).toBe(0)
  }
  return { ...ports, transaction, inTransaction, anonymize, expectNothingWritten }
}

test("le compte devient « Compte supprimé », déconnecté, sans code, photo ni adhésion ouverte, en une transaction", async () => {
  const world = setup()
  const { user: account, requestedOn } = granted(await world.anonymize())
  expect(account).toBe(STUDENT)
  expect(requestedOn).toBe("2026-09-20")
  expect(world.users.received("anonymize")).toEqual([{ userId: 8, firstName: "Compte", lastName: "supprimé", at: NOW }])
  expect(world.sessions.received("destroyAllFor")).toEqual([{ userId: 8 }])
  expect(world.secondFactors.received("reset")).toEqual([{ userId: 8 }])
  expect(world.pinRecoveries.received("destroyAllFor")).toEqual([{ userId: 8 }])
  expect(world.loginAttempts.received("destroyAllFor")).toEqual([{ userId: 8, contact: "0100000008" }])
  expect(world.invitations.received("destroyAllFor")).toEqual([{ userId: 8, contact: "0100000008" }])
  expect(world.memberships.received("leaveAll")).toEqual([{ studentId: 8, at: NOW }])
  expect(world.photos.received("remove")).toEqual([{ userId: 8 }])
  expect(world.transaction.calls).toBe(1)
})

test("ses données d'apprentissage, de notification et d'usage s'effacent dans la transaction", async () => {
  const world = setup()
  granted(await world.anonymize())
  expect(world.learningData.received("eraseFor")).toEqual([{ studentId: 8 }])
  expect(world.pushData.received("eraseFor")).toEqual([{ userId: 8 }])
  expect(world.usageData.received("eraseFor")).toEqual([{ userId: 8 }])
  expect(world.inTransaction).toEqual([true, true, true, true])
  expect(world.transaction.isOpen).toBe(false)
})

test("le journal garde le membre de l'équipe et la date de la demande, jamais la donnée effacée", async () => {
  const { anonymize, auditLog } = setup()
  await anonymize()
  const metadata = { requested_on: "2026-09-20" }
  expect(auditLog.received("record")).toEqual([
    { action: "user.anonymized", actorId: 7, at: NOW, subjectType: "User", subjectId: 8, metadata },
  ])
  expect(JSON.stringify(auditLog.received("record"))).not.toMatch(/Awa|Koné|0100000008/)
})

test("la demande en attente du compte est traitée, dans la transaction, par le membre de l'équipe ; sans demande, le compte s'efface aussi", async () => {
  const { anonymize, deletionRequests, inTransaction, auditLog } = setup()
  granted(await anonymize())
  expect(deletionRequests.received("close")).toEqual([{ userId: 8, status: "processed", closedById: 7, at: NOW }])
  expect(inTransaction).not.toContain(false)
  expect(auditLog.received("record")).toHaveLength(1)
})

test("une demande reçue aujourd'hui est traitée", async () => {
  expect(codeOf(await setup().anonymize({ requestedOn: "2026-10-02" }))).toBe("ok")
})

test.each([
  ["un élève", actor("student", 8)],
  ["un enseignant", actor("teacher", 10)],
  ["une direction", actor("school_admin", 12, { schoolId: 3 })],
  ["un visiteur", null],
  ["l'équipe contenu", actor("team", 7, { teamRole: "content" })],
  ["l'équipe terrain", actor("team", 7, { teamRole: "field" })],
])("%s est refusé, sans écriture", async (_who, by) => {
  const { anonymize, expectNothingWritten } = setup()
  expect(codeOf(await anonymize({ by }))).toBe("forbidden")
  expectNothingWritten()
})

test.each([
  ["un compte enseignant est refusé : seul un élève s'efface sur demande", TEACHER.publicId, "forbidden"],
  ["un compte d'équipe est refusé", MEMBER.publicId, "forbidden"],
  ["un compte inconnu est introuvable", "inconnu", "not_found"],
])("%s", async (_title, target, code) => {
  const { anonymize, expectNothingWritten } = setup()
  expect(codeOf(await anonymize({ target }))).toBe(code)
  expectNothingWritten()
})

test("un compte déjà effacé est un conflit", async () => {
  const { anonymize, expectNothingWritten } = setup()
  expect(refusal(await anonymize({ target: GONE.publicId }))).toEqual(["conflict", { base: ["already_anonymized"] }])
  expectNothingWritten()
})

test.each([
  ["", "blank"],
  ["pas une date", "blank"],
  ["2026-10-03", "in_future"],
])("la date de la demande est obligatoire et jamais future : « %s »", async (requestedOn, error) => {
  const { anonymize, expectNothingWritten } = setup()
  expect(refusal(await anonymize({ requestedOn }))).toEqual(["invalid", { requested_on: [error] }])
  expectNothingWritten()
})
