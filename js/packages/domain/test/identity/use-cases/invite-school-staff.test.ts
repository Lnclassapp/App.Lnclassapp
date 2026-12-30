import { describe, expect, test } from "vitest"
import { SchoolStaffInvitationInput } from "../../../src/identity/dtos/school-staff-invitation-input.ts"
import type { Actor } from "../../../src/identity/entities/actor.ts"
import { InviteSchoolStaffPolicy } from "../../../src/identity/policies/invite-school-staff-policy.ts"
import { InviteSchoolStaff } from "../../../src/identity/use-cases/invite-school-staff.ts"
import { School } from "../../../src/school/entities/school.ts"
import type { SchoolRepositoryPort } from "../../../src/school/ports/school-repository-port.ts"
import type { StaffRepositoryPort } from "../../../src/school/ports/staff-repository-port.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import {
  actor,
  codeOf,
  digest,
  FakeTransaction,
  fake,
  fakeAudit,
  fakeInvitations,
  fakeUsers,
  granted,
  HOUR,
  later,
  refusal,
  SECOND,
  user,
} from "../fakes.ts"

const NOW = new Date("2026-09-29T12:00:00Z")
const KEY = "k".repeat(32)

type Options = {
  contact?: string
  schoolPublicId?: string
  position?: string | null
  by?: Actor | null
  status?: string
  heads?: number[]
  pendingUntil?: Date
  hasAccount?: boolean
}
async function invite(options: Options = {}) {
  const { contact = "07 00 00 00 09", schoolPublicId = "bouake", position = "educator", heads = [] } = options
  const { by = actor("team", 7, { teamRole: "field" }), status = "active" } = options
  const { invitations, created } = fakeInvitations(options.pendingUntil)
  const school = new School({
    id: 2,
    publicId: "bouake",
    drenaId: 1,
    name: "Lycée Moderne de Bouaké",
    schoolType: "public",
    cycle: "both",
    status,
  })
  const schools = fake<SchoolRepositoryPort>({ findByPublicId: async ({ publicId }) => (publicId === "bouake" ? school : null) })
  const [auditLog, transaction] = [fakeAudit(), new FakeTransaction()]
  const useCase = new InviteSchoolStaff({
    invitations,
    users: fakeUsers(options.hasAccount ? [user("teacher", 3, { contact: "0700000009" })] : []),
    schools,
    staffs: fake<StaffRepositoryPort>({ isHeadTaken: async ({ schoolId }) => heads.includes(schoolId) }),
    auditLog,
    transaction,
    policy: new InviteSchoolStaffPolicy(),
    digestKey: KEY,
    clock: fixedClock(NOW),
  })
  const result = await useCase.call({ actor: by, dto: new SchoolStaffInvitationInput({ contact, schoolPublicId, position }) })
  return { result, invitations, created, schools, auditLog, transaction }
}

test("DS-01, ED-14 : une invitation pour cet établissement, avec sa fonction, 72 h, auditée, le jeton en clair rendu une fois", async () => {
  const { result, created, auditLog, transaction } = await invite()
  const { invitation, token } = granted(result)
  expect(token).toMatch(/^[1-9A-HJ-NP-Za-km-z]{32}$/)
  expect(created).toEqual([
    {
      kind: "school_staff",
      contact: "0700000009",
      teamRole: null,
      invitedById: 7,
      tokenDigest: digest(token, KEY),
      expiresAt: later(NOW, 72 * HOUR),
      schoolId: 2,
      position: "educator",
    },
  ])
  expect(invitation.id).toBe(31)
  expect(transaction.calls).toBe(1)
  const metadata = { kind: "school_staff", school_id: 2, position: "educator" }
  expect(auditLog.received("record")).toEqual([
    { action: "invitation.sent", actorId: 7, at: NOW, subjectType: "Invitation", subjectId: 31, metadata },
  ])
})

describe("refus, sans aucune invitation créée", () => {
  test.each<[string, Options, string, object]>([
    ["DS-02 : un établissement inactif", { status: "inactive" }, "invalid", { school: ["inactive"] }],
    ["DS-02 : un établissement en brouillon", { status: "draft" }, "invalid", { school: ["inactive"] }],
    ["ED-14 : une fonction absente", { position: null }, "invalid", { position: ["blank"] }],
    ["ED-14 : une fonction vide", { position: "" }, "invalid", { position: ["blank"] }],
    ["ED-14 : une fonction hors de la liste", { position: "principal" }, "invalid", { position: ["blank"] }],
    ["ED-15 : un second chef d'établissement", { position: "head", heads: [2] }, "conflict", { position: ["head_taken"] }],
    ["un établissement inconnu", { schoolPublicId: "ailleurs" }, "not_found", {}],
    ["DS-02 : un numéro déjà lié à un compte", { hasAccount: true }, "conflict", { contact: ["taken"] }],
    ["un numéro vide", { contact: " " }, "invalid", { contact: ["blank"] }],
    ["un numéro mal formé", { contact: "0811223344" }, "invalid", { contact: ["invalid"] }],
  ])("%s", async (_title, options, code, errors) => {
    const { result, created, auditLog, transaction } = await invite(options)
    expect(refusal(result)).toEqual([code, errors])
    expect(created).toEqual([])
    expect(auditLog.called).toEqual([])
    expect(transaction.calls).toBe(0)
  })
})

test("ED-15 : le chef d'un autre établissement ne compte pas, et une autre fonction passe", async () => {
  expect(codeOf((await invite({ position: "head", heads: [99] })).result)).toBe("ok")
  expect(codeOf((await invite({ position: "deputy", heads: [2] })).result)).toBe("ok")
})

test("un numéro qui attend déjà une invitation valable est un conflit, sans audit", async () => {
  const { result, auditLog } = await invite({ pendingUntil: later(NOW, SECOND) })
  expect(refusal(result)).toEqual(["conflict", { contact: ["already_invited"] }])
  expect(auditLog.called).toEqual([])
})

test("une invitation périmée jamais acceptée est d'abord révoquée et n'en bloque plus une nouvelle", async () => {
  const { result, invitations } = await invite({ pendingUntil: NOW })
  granted(result)
  expect(invitations.received("revokeExpired")).toEqual([{ kind: "school_staff", contact: "0700000009", at: NOW }])
})

test("un numéro mal formé est gardé tel que tapé", () => {
  expect(new SchoolStaffInvitationInput({ contact: "08 11 22 33 44" }).rawContact).toBe("08 11 22 33 44")
})

test.each([
  ["un visiteur", null],
  ["l'équipe contenu", actor("team", 8, { teamRole: "content" })],
  ["une direction", actor("school_admin", 9, { schoolId: 2 })],
  ["un enseignant", actor("teacher", 3, { schoolId: 2 })],
])("DS-04 : %s est refusé, sans lire l'établissement", async (_who, by) => {
  const { result, schools, invitations, auditLog } = await invite({ by })
  expect(codeOf(result)).toBe("forbidden")
  expect([...schools.called, ...invitations.called, ...auditLog.called]).toEqual([])
})
