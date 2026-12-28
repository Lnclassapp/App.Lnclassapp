import { beforeEach, describe, expect, test } from "vitest"
import { InvitationAcceptanceInput } from "../../../src/identity/dtos/invitation-acceptance-input.ts"
import { Invitation, type InvitationFields } from "../../../src/identity/entities/invitation.ts"
import type { User } from "../../../src/identity/entities/user.ts"
import type { InvitationRepositoryPort } from "../../../src/identity/ports/invitation-repository-port.ts"
import type { RegistrationRepositoryPort } from "../../../src/identity/ports/registration-repository-port.ts"
import { AcceptInvitation } from "../../../src/identity/use-cases/accept-invitation.ts"
import type { StaffAttachment, StaffRepositoryPort } from "../../../src/school/ports/staff-repository-port.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { failure, success } from "../../../src/shared/result.ts"
import {
  codeOf,
  digest,
  errorKeys,
  type Fake,
  FakeTransaction,
  fake,
  fakeAudit,
  granted,
  HOUR,
  later,
  refusal,
  SECOND,
  saved,
} from "../fakes.ts"

const NOW = new Date("2026-09-25T12:00:00Z")
const KEY = "k".repeat(32)
const TOKEN = "T".repeat(32)

let invitations: Fake<InvitationRepositoryPort>
let registrations: Fake<RegistrationRepositoryPort>
let staffs: Fake<StaffRepositoryPort>
let audit: ReturnType<typeof fakeAudit>
let transaction: FakeTransaction

const invitation = (fields: Partial<InvitationFields> = {}): Invitation =>
  new Invitation({
    id: 31,
    kind: "team",
    contact: "0700000009",
    teamRole: "content",
    invitedById: 7,
    expiresAt: later(NOW, HOUR),
    ...fields,
  })
const staffInvitation = (position = "educator"): Invitation => invitation({ kind: "school_staff", teamRole: null, schoolId: 2, position })

/** outcome : un code que le port ne promet pas, pour vérifier que le cas d'usage ne le prend pas pour un succès. */
function useCase(
  pending: Invitation,
  { taken = false, head = false, outcome }: { taken?: boolean; head?: boolean; outcome?: string } = {},
) {
  invitations = fake<InvitationRepositoryPort>({
    findByTokenDigest: async ({ tokenDigest }) => (tokenDigest === digest(TOKEN, KEY) ? pending : null),
    markAccepted: async () => true,
  })
  registrations = fake<RegistrationRepositoryPort>({
    createFromInvitation: async ({ user }) => (taken ? failure("conflict", { contact: ["taken"] }) : success(saved(user, 44))),
  })
  staffs = fake<StaffRepositoryPort>({
    attach: async ({ position }) => (outcome as StaffAttachment | undefined) ?? (head && position === "head" ? "head_taken" : "attached"),
  })
  audit = fakeAudit()
  transaction = new FakeTransaction()
  return new AcceptInvitation({
    invitations,
    registrations,
    staffs,
    auditLog: audit,
    transaction,
    digestKey: KEY,
    clock: fixedClock(NOW),
  })
}
const form = (fields: ConstructorParameters<typeof InvitationAcceptanceInput>[0] = {}) =>
  new InvitationAcceptanceInput({
    lastName: " Koné ",
    firstName: "Awa  Marie",
    gender: "female",
    pin: "4821",
    pinConfirmation: "4821",
    ...fields,
  })
const accept = (pending: Invitation, options?: Parameters<typeof useCase>[1], dto = form()) =>
  useCase(pending, options).call({ token: TOKEN, dto })
const created = () => registrations.received("createFromInvitation") as { user: User; pin: string }[]

beforeEach(() => {
  useCase(invitation())
})

test("le lien crée un compte d'équipe avec le rôle et le numéro invités ; l'invitation est acceptée et auditée", async () => {
  const account = granted(await accept(invitation()))
  const { user, ...rest } = created()[0] ?? {}
  expect(created()).toHaveLength(1)
  const invited = { lastName: "Koné", firstName: "Awa Marie", contact: "0700000009", gender: "female", role: "team", teamRole: "content" }
  expect(user).toMatchObject(invited)
  expect(rest).toEqual({ pin: "4821", invitationId: 31, at: NOW })
  expect(account).toMatchObject({ id: 44, ...invited })
  expect(invitations.received("markAccepted")).toEqual([{ id: 31, userId: 44, at: NOW }])
  expect(transaction.calls).toBe(1)
  expect(audit.received("record")).toEqual([
    { action: "invitation.accepted", actorId: 44, at: NOW, subjectType: "Invitation", subjectId: 31, metadata: { team_role: "content" } },
  ])
  expect(staffs.called).toEqual([])
})

test("DS-03 : le lien d'une direction crée un school_admin sans rôle d'équipe, rattaché à son établissement dans la même transaction", async () => {
  granted(await accept(staffInvitation()))
  expect(created()[0]?.user).toMatchObject({
    lastName: "Koné",
    firstName: "Awa Marie",
    contact: "0700000009",
    gender: "female",
    role: "school_admin",
    teamRole: null,
  })
  expect(staffs.received("attach")).toEqual([{ userId: 44, schoolId: 2, invitedById: 7, position: "educator", at: NOW }])
  expect(invitations.received("markAccepted")).toEqual([{ id: 31, userId: 44, at: NOW }])
  expect(transaction.calls).toBe(1)
  const metadata = { kind: "school_staff", school_id: 2, position: "educator" }
  expect(audit.received("record")).toEqual([
    { action: "invitation.accepted", actorId: 44, at: NOW, subjectType: "Invitation", subjectId: 31, metadata },
  ])
})

test("ED-14 : la fonction choisie par l'équipe devient celle du rattachement", async () => {
  granted(await accept(staffInvitation("head")))
  expect(staffs.received("attach")).toMatchObject([{ position: "head" }])
})

test("un code de rattachement inconnu du port lève au lieu de passer pour un succès", async () => {
  await expect(accept(staffInvitation(), { outcome: "unexpected" })).rejects.toThrow(/unexpected/)
  expect(invitations.received("markAccepted")).toEqual([])
})

test("un chef arrivé entre-temps : conflit, rien d'accepté ni d'audité", async () => {
  expect(refusal(await accept(staffInvitation("head"), { head: true }))).toEqual(["conflict", { base: ["head_taken"] }])
  expect(invitations.received("markAccepted")).toEqual([])
  expect(audit.called).toEqual([])
})

test("check trouve une invitation de direction en attente", async () => {
  expect(granted(await useCase(staffInvitation()).check({ token: TOKEN })).schoolId).toBe(2)
})

test("l'invitation d'amorçage, sans invitant, donne un admin", async () => {
  expect(granted(await accept(invitation({ teamRole: "admin", invitedById: null }))).teamRole).toBe("admin")
})

test("un jeton inconnu est introuvable", async () => {
  expect(codeOf(await useCase(invitation()).call({ token: "X".repeat(32), dto: form() }))).toBe("not_found")
  expect(created()).toEqual([])
  expect(codeOf(await useCase(invitation()).check({ token: "" }))).toBe("not_found")
})

describe("un lien fini est expiré, même avec un formulaire invalide", () => {
  test.each<[string, Partial<InvitationFields>]>([
    ["périmé", { expiresAt: NOW }],
    ["déjà accepté", { acceptedAt: later(NOW, -HOUR), acceptedUserId: 40 }],
    ["révoqué", { revokedAt: later(NOW, -HOUR) }],
  ])("%s", async (_state, fields) => {
    expect(codeOf(await accept(invitation(fields), {}, form({ pin: "" })))).toBe("expired")
    expect(created()).toEqual([])
    expect(transaction.calls).toBe(0)
  })
})

test("check trouve une invitation en attente et dit expirée celle qui l'est, sans écrire", async () => {
  expect(granted(await useCase(invitation()).check({ token: TOKEN })).id).toBe(31)
  expect(codeOf(await useCase(invitation({ expiresAt: later(NOW, -SECOND) })).check({ token: TOKEN }))).toBe("expired")
  expect(created()).toEqual([])
})

test("un formulaire invalide est refusé champ par champ", async () => {
  const result = await accept(invitation(), {}, form({ lastName: "", gender: "other", pin: "12a4", pinConfirmation: "1234" }))
  expect(codeOf(result)).toBe("invalid")
  expect(errorKeys(result)).toEqual(["last_name", "gender", "pin", "pin_confirmation"])
  expect(created()).toEqual([])
})

test.each([
  ["équipe", invitation()],
  ["direction", staffInvitation()],
])("un numéro qui a reçu un compte entre-temps (%s) : conflit de tout le formulaire, sans audit", async (_kind, pending) => {
  expect(refusal(await accept(pending, { taken: true }))).toEqual(["conflict", { base: ["contact_taken"] }])
  expect(invitations.received("markAccepted")).toEqual([])
  expect(staffs.called).toEqual([])
  expect(audit.called).toEqual([])
})
